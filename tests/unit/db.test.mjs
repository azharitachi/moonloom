// Checks the console database: the local SQLite copy, moving old files in, and the Worker side the container talks to.
//   node tests/unit/db.test.mjs
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { dbHandler } from '../../cloud/db-handler.js';

let pass = 0;
let bad = 0;
const ok = (item, match) => {
  item ? pass++ : bad++;
  console.log(`${item ? '✓' : '✗'} ${match}`);
};
const tmp = mkdtempSync(join(tmpdir(), 'mldb-'));

// ---- the Worker side, against a real SQL engine with the real migration -----------------------------------------------------
const { DatabaseSync } = await import('node:sqlite');
const sqlite = new DatabaseSync(':memory:');
const db = await import('../../scripts/lib/db.mjs');
db.applyMigrations(sqlite);
const d1 = {
  prepare(sql) {
    const mk = (args) => ({
      bind: (...value) => mk(value),
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      run: () => sqlite.prepare(sql).run(...args),
    });
    return mk([]);
  },
  batch: async (list) => list.map((item) => item.run()),
};
const env = { DB: d1 };
const call = (method, path, body) =>
  dbHandler(
    new Request(`http://db.worker${path}`, {
      method,
      body: body ? JSON.stringify(body) : undefined,
    }),
    env,
  );
let response = await call('POST', '/ops', [
  { t: 'put', kind: 'customer', key: 'a', data: '{"slug":"a"}' },
  { t: 'put', kind: 'customer', key: 'a', data: '{"slug":"a","x":1}' },
  { t: 'put', kind: 'setting', key: 'main', data: '{}' },
  { t: 'del', kind: 'setting', key: 'main' },
  {
    t: 'job',
    id: 'j1',
    title: 'T',
    status: 'done',
    started: 'x',
    finished: 'y',
    who: '',
    error: '',
    log: 'l',
  },
]);
ok(response.status === 200, 'the Worker applies a batch of operations');
response = await (await call('GET', '/load')).json();
ok(
  response.records.length === 1 && JSON.parse(response.records[0].data).x === 1,
  'saving twice keeps one row with the newest value; deleting removes the row',
);
ok(sqlite.prepare('SELECT * FROM jobs').all().length === 1, 'a finished job is kept in history');
response = await call('POST', '/ops', [{ t: 'sql', sql: 'DROP TABLE admins' }]);
ok(
  response.status === 400 && sqlite.prepare('SELECT * FROM admins').all(),
  'free-form SQL is refused',
);
ok((await call('GET', '/other')).status === 404, 'other paths are refused');

// ---- the local database and the move from the old files ---------------------------------------------------------------------------
const customers = join(tmp, 'customers');
mkdirSync(customers);
writeFileSync(join(customers, 'acme.json'), JSON.stringify({ slug: 'acme', name: 'Acme' }));
writeFileSync(join(customers, '_settings.json'), JSON.stringify({ support_name: 'Me' }));
writeFileSync(
  join(customers, '_billing.json'),
  JSON.stringify({ nextInvoice: 3, nextReceipt: 2, invoices: [{ id: 'abc', no: 'INV-0001' }] }),
);
writeFileSync(join(customers, 'acme.env.json'), JSON.stringify({ vars: { A: '1' }, secrets: {} }));
writeFileSync(join(customers, 'acme.secret'), 'postgres://x\n');
writeFileSync(join(tmp, 'wrangler.acme.toml'), 'name = "acme"');
const child = (code) =>
  new Promise((res) => {
    const currentSpawn = spawn('node', ['--input-type=module', '-e', code], {
      env: { ...process.env, CONSOLE_DB_FILE: join(tmp, 'x.db') },
      cwd: process.cwd(),
    });
    let out = '';
    currentSpawn.stdout.on('data', (event) => (out += event));
    currentSpawn.stderr.on('data', (event) => (out += event));
    currentSpawn.on('close', () => res(out.trim()));
  });
// import the old folder into a fresh database (the folder is passed in; nothing is moved for a foreign folder)
const out = await child(`
  const db = await import('${new URL('../../scripts/lib/db.mjs', import.meta.url).href}');
  const n = db.importLegacy('${customers}', { move: false, rootDir: '${tmp}' });
  console.log(JSON.stringify({ n, c: db.get('customer','acme').name, s: db.get('setting','main').support_name,
    b: db.get('billing','meta').nextInvoice, i: db.get('invoice','abc').no, e: db.get('env','acme').vars.A,
    sec: db.get('secret','acme'), f: db.get('file','wrangler.acme.toml') }));
`);
const got = JSON.parse(out.split('\n').pop());
ok(got.n === 6, 'every old file is found');
ok(
  got.c === 'Acme' && got.s === 'Me' && got.b === 3 && got.i === 'INV-0001',
  'stores, settings and invoices are moved in',
);
ok(
  got.e === '1' && got.sec === 'postgres://x' && /acme/.test(got.f),
  'env values, the database secret and the config file are moved in',
);
// a second process sees what the first one saved
const again = await child(`
  const db = await import('${new URL('../../scripts/lib/db.mjs', import.meta.url).href}');
  console.log(db.get('customer','acme')?.name, db.all('invoice').length);
`);
ok(
  again.split('\n').pop() === 'Acme 1',
  'the data is still there the next time (it is a database, not a cache)',
);
ok(
  !readdirSync(tmp).some((item) => item.endsWith('.db-journal')) && existsSync(join(tmp, 'x.db')),
  'the local database is one file',
);

// ---- the online side of db.mjs against a fake service --------------------------------------------------------------------------
let requests = 0;
const kept = [];
const srv = createServer((request, reply) => {
  const list = [];
  request.on('data', (event) => list.push(event));
  request.on('end', () => {
    requests++;
    if (request.url === '/load') return reply.end(JSON.stringify({ records: [] }));
    kept.push(...JSON.parse(Buffer.concat(list).toString()));
    reply.end('{"ok":true}');
  });
});
await new Promise((r2) => srv.listen(0, '127.0.0.1', r2));
const cloud = await child(`
  process.env.MOONLOOM_CLOUD = '1';
  process.env.DB_URL = 'http://127.0.0.1:${srv.address().port}';
  const db = await import('${new URL('../../scripts/lib/db.mjs', import.meta.url).href}');
  await db.init();
  for (let i = 0; i < 100; i++) db.put('invoice', 'i' + i, { n: i });
  console.log(db.get('invoice', 'i7').n, db.pendingWrites());
  await db.flush();
  console.log(db.pendingWrites());
`);
const lines = cloud.split('\n');
ok(
  lines.at(-2) === '7 100' && lines.at(-1) === '0',
  'online: reads are instant and writes are queued, then flushed',
);
ok(requests <= 5, `online: 100 changes travel in a few batches (${requests} requests)`);
srv.close();

// a database that refuses a save loses nothing: the change stays queued and is tried again
const flaky = createServer((request, reply) => {
  const list = [];
  request.on('data', (event) => list.push(event));
  request.on('end', () => {
    if (request.url === '/load') return reply.end(JSON.stringify({ records: [] }));
    reply.writeHead(503).end('busy');
  });
});
await new Promise((r2) => flaky.listen(0, '127.0.0.1', r2));
const retried = await child(`
  process.env.MOONLOOM_CLOUD = '1';
  process.env.DB_URL = 'http://127.0.0.1:${flaky.address().port}';
  const db = await import('${new URL('../../scripts/lib/db.mjs', import.meta.url).href}');
  await db.init();
  db.put('approval', 'a1', { n: 1 });
  await db.flush().catch((error) => console.log('failed: ' + error.message.slice(0, 30)));
  console.log('waiting ' + db.pendingWrites());
`).catch((error) => String(error));
ok(
  retried.includes('failed: The console database refused') && retried.includes('waiting 1'),
  'online: a refused save stays queued instead of being forgotten',
);
flaky.close();
console.log(`\n${pass} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
