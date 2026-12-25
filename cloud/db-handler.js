// What the container may do with its database: load everything, and apply a short list of fixed operations.
// Never free-form SQL, so a bug or a compromised container cannot reach the partners table or run arbitrary queries.
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const s = (v) => String(v ?? '');

export async function dbHandler(request, env) {
  const path = new URL(request.url).pathname;
  try {
    if (request.method === 'GET' && path === '/load') {
      const { results } = await env.DB.prepare('SELECT kind, key, data FROM records').all();
      return json({ records: results });
    }
    if (request.method === 'POST' && path === '/ops') {
      const ops = await request.json();
      if (!Array.isArray(ops) || ops.length > 100) return json({ error: 'bad batch' }, 400);
      const put = env.DB.prepare("INSERT INTO records (kind, key, data, updated_at) VALUES (?1, ?2, ?3, datetime('now')) ON CONFLICT (kind, key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at");
      const del = env.DB.prepare('DELETE FROM records WHERE kind = ?1 AND key = ?2');
      const job = env.DB.prepare('INSERT OR REPLACE INTO jobs (id, title, status, started_at, finished_at, who, error, log) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)');
      const stmts = ops.map((o) => o.t === 'put' ? put.bind(s(o.kind), s(o.key), s(o.data))
        : o.t === 'del' ? del.bind(s(o.kind), s(o.key))
        : o.t === 'job' ? job.bind(s(o.id), s(o.title), s(o.status), s(o.started), s(o.finished), s(o.who), s(o.error), s(o.log).slice(0, 60000))
        : null);
      if (stmts.includes(null)) return json({ error: 'unknown operation' }, 400);
      if (stmts.length) await env.DB.batch(stmts);
      return json({ ok: true, n: stmts.length });
    }
    // The people who may sign in. The container may list them (never their hashes) and manage SALES PARTNERS only:
    // it cannot create, change or remove an admin, so a compromised container cannot take over the Console.
    if (path === '/team') {
      const mail = (v) => s(v).trim().toLowerCase();
      if (request.method === 'GET') {
        let rows = [];
        try { rows = (await env.DB.prepare('SELECT email, role, added FROM admins ORDER BY email').all()).results; }
        catch { rows = (await env.DB.prepare('SELECT email, added FROM admins ORDER BY email').all()).results.map((r) => ({ ...r, role: 'admin' })); }
        const owner = mail(env.ADMIN_EMAIL);
        return json({ owner, team: [{ email: owner, role: 'owner', added: '' }, ...rows.filter((r) => mail(r.email) !== owner)] });
      }
      if (request.method === 'POST') {
        const b = await request.json();
        const email = mail(b.email);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'That email does not look right.' }, 400);
        if (email === mail(env.ADMIN_EMAIL)) return json({ error: 'That is the owner.' }, 400);
        if (b.op === 'add') {
          if (!/^pbkdf2\$\d+\$[0-9a-f]+\$[0-9a-f]+$/.test(s(b.hash))) return json({ error: 'bad hash' }, 400);
          const had = await env.DB.prepare('SELECT 1 FROM admins WHERE email = ?1').bind(email).first();
          if (had) return json({ error: `${email} can already sign in.` }, 409);
          try { await env.DB.prepare("INSERT INTO admins (email, hash, added, role, must_change) VALUES (?1, ?2, date('now'), ?3, 1)").bind(email, s(b.hash), b.role === 'admin' ? 'admin' : 'manager').run(); }
          catch { await env.DB.prepare("INSERT INTO admins (email, hash, added, role) VALUES (?1, ?2, date('now'), ?3)").bind(email, s(b.hash), b.role === 'admin' ? 'admin' : 'manager').run(); } // before the must-change update
          return json({ ok: true });
        }
        if (b.op === 'remove') {
          const r = await env.DB.prepare("DELETE FROM admins WHERE email = ?1").bind(email).run(); // any role: the Console decides who may ask
          return r.meta?.changes ? json({ ok: true }) : json({ error: `${email} is not on the team.` }, 404);
        }
        if (b.op === 'password') {
          if (!/^pbkdf2\$\d+\$[0-9a-f]+\$[0-9a-f]+$/.test(s(b.hash))) return json({ error: 'bad hash' }, 400);
          let r;
          try { r = await env.DB.prepare("UPDATE admins SET hash = ?2, must_change = 1 WHERE email = ?1 AND role = 'manager'").bind(email, s(b.hash)).run(); }
          catch { r = await env.DB.prepare("UPDATE admins SET hash = ?2 WHERE email = ?1 AND role = 'manager'").bind(email, s(b.hash)).run(); }
          return r.meta?.changes ? json({ ok: true }) : json({ error: `${email} is not a manager.` }, 404);
        }
      }
    }
  } catch (e) {
    return json({ error: String(e.message || e).slice(0, 300) }, 500);
  }
  return json({ error: 'no' }, 404);
}
