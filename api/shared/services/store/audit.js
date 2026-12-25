import { newId, nowIso } from '../../lib/ids.js';

// A record of who changed what. Written by middleware/audit.js after every successful change made by signed-in staff.
const SECRET = /pass|pin\b|token|secret|salt|credential|card|cvv|otp|key/i;
const VERBS = { POST: 'Added', PUT: 'Changed', PATCH: 'Changed', DELETE: 'Removed' };
const ID = /^(?:[0-9a-f]{8}-[0-9a-f-]{20,}|[0-9a-f]{16,}|\d+)$/i;
const KEEP_DAYS = 365;
const MAX_BODY = 40000;

// "/api/admin/orders/abc123/status" -> { entity: 'orders', entityId: 'abc123', sub: 'status' }
export function describe(method, path) {
  const parts = path
    .replace(/^\/api\//, '')
    .split('/')
    .filter(Boolean);
  const area = ['admin', 'branch', 'stock', 'pos', 'pharmacist'].includes(parts[0])
    ? parts.shift()
    : '';
  const entity = parts.shift() || area || 'store';
  let entityId = null;
  if (parts.length && ID.test(parts[0])) entityId = parts.shift();
  const sub = parts.join(' ').replace(/[-_]/g, ' ').trim();
  const verb = sub && method === 'POST' ? 'Ran' : VERBS[method] || method;
  const what = entity.replace(/[-_]/g, ' ');
  const prefix = area && area !== 'admin' && area !== entity ? `${area} ` : '';
  return {
    entity,
    entityId,
    summary: `${verb} ${prefix}${what}${sub ? `: ${sub}` : ''}`,
  };
}

// The few plain values that say what changed (never secrets, never long text).
export function redact(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const out = {};
  for (const [key, statements] of Object.entries(body).slice(0, 14)) {
    if (SECRET.test(key)) continue;
    if (statements === null || ['string', 'number', 'boolean'].includes(typeof statements))
      out[key] = typeof statements === 'string' ? statements.slice(0, 80) : statements;
    else if (Array.isArray(statements))
      out[key] = `${statements.length} item${statements.length === 1 ? '' : 's'}`;
  }
  return Object.keys(out).length ? out : null;
}

export const readableBody = async (context) => {
  const type = context.req.header('content-type') || '';
  if (!type.includes('application/json')) return null;
  if (Number(context.req.header('content-length')) > MAX_BODY) return null;
  try {
    return await context.req.raw.clone().json();
  } catch {
    return null;
  }
};

export async function record(db, event) {
  try {
    await db.run(
      `INSERT INTO audit_log (id, at, user_id, user_email, role, method, path, status, entity, entity_id, summary, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId(),
        nowIso(),
        event.user?.id || null,
        event.user?.email || null,
        event.user?.role || null,
        event.method,
        String(event.path).slice(0, 200),
        event.status,
        event.entity || null,
        event.entityId || null,
        event.user?.imp ? `${event.summary} (done by ${event.user.imp})` : event.summary,
        event.detail ? JSON.stringify(event.detail) : null,
      ],
    );
    if (Math.random() < 0.01)
      await db.run('DELETE FROM audit_log WHERE at < ?', [
        new Date(Date.now() - KEEP_DAYS * 86400000).toISOString(),
      ]);
  } catch {
    /* the history must never stop the work (table missing before the migration, database busy) */
  }
}

// Admin -> Activity: newest first, filtered by person, area, date or words.
export async function list(db, query = {}) {
  const where = [];
  const params = [];
  if (query.user) {
    where.push('user_email = ?');
    params.push(String(query.user));
  }
  if (query.entity) {
    where.push('entity = ?');
    params.push(String(query.entity));
  }
  if (query.from) {
    where.push('at >= ?');
    params.push(String(query.from));
  }
  if (query.to) {
    where.push('at < ?');
    params.push(String(query.to));
  }
  if (query.q) {
    where.push('(summary LIKE ? OR user_email LIKE ? OR entity_id LIKE ? OR detail LIKE ?)');
    const like = `%${String(query.q).slice(0, 60).replace(/[%_]/g, '')}%`;
    params.push(like, like, like, like);
  }
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const offset = Math.max(0, Number(query.offset) || 0);
  const rows = await db.all(
    `SELECT id, at, user_email, role, method, path, entity, entity_id, summary, detail FROM audit_log
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit + 1, offset],
  );
  const [users, entities] = await Promise.all([
    db.all(
      'SELECT DISTINCT user_email AS v FROM audit_log WHERE user_email IS NOT NULL ORDER BY v',
    ),
    db.all('SELECT DISTINCT entity AS v FROM audit_log WHERE entity IS NOT NULL ORDER BY v'),
  ]);
  return {
    items: rows
      .slice(0, limit)
      .map((row) => ({ ...row, detail: row.detail ? JSON.parse(row.detail) : null })),
    more: rows.length > limit,
    users: users.map((user) => user.v),
    entities: entities.map((entity) => entity.v),
  };
}
