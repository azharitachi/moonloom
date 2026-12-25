// The Console's own database. Everything the console keeps (stores, settings, invoices, keys, partners, history) is a row here:
//   online  -> a Cloudflare D1 database, reached through the gate Worker at http://db.worker (the container holds no key for it)
//   on this computer -> a SQLite database, customers/console.db
// Reads are served from memory (loaded once at start), so pages open instantly; writes go to the database straight away
// (local) or in small batches within a fraction of a second (online). Call `await flush()` when a change must be safe.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './subscription-core.mjs';

const CLOUD = () => process.env.MOONLOOM_CLOUD === '1';
export const DB_URL = () => process.env.DB_URL || 'http://db.worker';
const dir = join(root, 'customers');
const mem = new Map(); // kind -> Map(key -> value)
let sqlite = null; // local backend
let started = false;
const queue = []; // online: operations not yet sent
let sending = null;
let timer = null;
let lastError = '';

const bucket = (kind) => mem.get(kind) || mem.set(kind, new Map()).get(kind);
const enc = (value) => (typeof value === 'string' ? value : JSON.stringify(value));
const isText = (kind) => kind === 'file' || kind === 'secret';
const dec = (kind, data) => (isText(kind) ? data : JSON.parse(data));

// ---- local backend --------------------------------------------------------------------------------------------------------
function openLocalSync() {
  // node:sqlite is built in; require() keeps this synchronous so every script can use the database straight away
  const warn = process.emitWarning;
  process.emitWarning = (item, ...value) =>
    /SQLite/.test(String(item)) ? undefined : warn.call(process, item, ...value);
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  process.emitWarning = warn;
  const path = process.env.CONSOLE_DB_FILE || join(dir, 'console.db');
  mkdirSync(join(path, '..'), { recursive: true });
  return new DatabaseSync(path);
}
const migrationsDir = join(root, 'console/migrations');
export function applyMigrations(db, files = readdirSync(migrationsDir)) {
  db.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TEXT)');
  const done = new Set(
    db
      .prepare('SELECT name FROM _migrations')
      .all()
      .map((item) => item.name),
  );
  for (const file of files.filter((currentFile) => currentFile.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    db.prepare("INSERT INTO _migrations VALUES (?, datetime('now'))").run(file);
  }
}

// ---- starting ---------------------------------------------------------------------------------------------------------------
// Local: synchronous (so any script can just use it). Online: `await init()` once at start.
export function ensure() {
  if (started) return;
  if (CLOUD()) throw new Error('The console database is not loaded yet (call init first).');
  sqlite = openLocalSync();
  applyMigrations(sqlite);
  for (const item of sqlite.prepare('SELECT kind, key, data FROM records').all())
    bucket(item.kind).set(item.key, dec(item.kind, item.data));
  started = true;
  importLegacy(dir); // old files that are still lying around (never overwrites what the database already has)
}
export async function init(log = () => {}) {
  if (started) return;
  if (!CLOUD()) return ensure();
  const res = await fetch(`${DB_URL()}/load`);
  if (!res.ok) throw new Error(`Could not open the console database (${res.status}).`);
  for (const record of (await res.json()).records || [])
    bucket(record.kind).set(record.key, dec(record.kind, record.data));
  started = true;
  log(`[db] loaded ${[...mem.values()].reduce((total, item) => total + item.size, 0)} records.`);
}
export const isEmpty = () => ![...mem.values()].some((item) => item.size);

// ---- reading and writing -----------------------------------------------------------------------------------------------
export function get(kind, key) {
  ensure();
  const value = mem.get(kind)?.get(key);
  return value === undefined ? undefined : structuredClone(value);
}
export const has = (kind, key) => (ensure(), !!mem.get(kind)?.has(key));
export function all(kind) {
  ensure();
  return [...(mem.get(kind)?.entries() || [])].map(([key, value]) => ({
    key,
    value: structuredClone(value),
  }));
}
export function put(kind, key, value) {
  ensure();
  bucket(kind).set(key, structuredClone(value));
  write({ t: 'put', kind, key, data: enc(value) });
}
export function del(kind, key) {
  ensure();
  if (mem.get(kind)?.delete(key)) write({ t: 'del', kind, key });
}
export function recordJob(job) {
  if (!started) return;
  write({
    t: 'job',
    id: job.id,
    title: job.title,
    status: job.status,
    started: new Date(job.startedAt).toISOString(),
    finished: new Date().toISOString(),
    who: job.who || '',
    error: job.error || '',
    log: job.lines.slice(-400).join('\n'),
  });
}

function runLocal(op) {
  if (op.t === 'put')
    sqlite
      .prepare(
        "INSERT INTO records (kind, key, data, updated_at) VALUES (?, ?, ?, datetime('now')) ON CONFLICT (kind, key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
      )
      .run(op.kind, op.key, op.data);
  else if (op.t === 'del')
    sqlite.prepare('DELETE FROM records WHERE kind = ? AND key = ?').run(op.kind, op.key);
  else if (op.t === 'job')
    sqlite
      .prepare('INSERT OR REPLACE INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(op.id, op.title, op.status, op.started, op.finished, op.who, op.error, op.log);
}
function write(op) {
  if (sqlite) return runLocal(op);
  queue.push(op);
  clearTimeout(timer);
  timer = setTimeout(() => kick(), 150);
  timer.unref?.();
}

// Online: flush in the background. A failed save is NOT forgotten: it is tried again after a growing pause (1 s, 2 s, 5 s, 10 s,
// then every 30 s), so one hiccup does not leave a change in memory only, where it would vanish when the container restarts.
const PAUSES = [1000, 2000, 5000, 10000, 30000];
let attempts = 0;
function kick() {
  flush().then(
    () => {
      attempts = 0;
    },
    (error) => {
      console.error(`[db] ${error.message} (${queue.length} change(s) waiting; trying again)`);
      timer = setTimeout(kick, PAUSES[Math.min(attempts, PAUSES.length - 1)]);
      attempts += 1;
      timer.unref?.();
    },
  );
}

const failed = []; // changes the database refused even on their own: set aside so they cannot hold back everything behind them
async function send(ops) {
  const res = await fetch(`${DB_URL()}/ops`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ops),
  });
  if (!res.ok) {
    lastError = `${res.status} ${(await res.text()).slice(0, 160)}`;
    throw Object.assign(new Error(`The console database refused a save (${lastError}).`), {
      status: res.status,
    });
  }
}
// Online: send what is waiting (in order, a batch at a time). Keeps everything queued while the database cannot be reached.
// When the database answers with an error for a batch, its changes are sent one by one, so one bad change cannot hold back the
// ones behind it. A change that is refused five rounds in a row is set aside (and reported) instead of blocking the queue forever.
const ROUNDS = 5;
export async function flush() {
  if (sqlite) return true;
  if (sending) await sending.catch(() => {});
  sending = (async () => {
    while (queue.length) {
      const batch = queue.slice(0, 40);
      try {
        await send(batch);
        queue.splice(0, batch.length);
        continue;
      } catch (error) {
        if (!error.status) throw error; // no answer at all: the database cannot be reached, nothing is lost, try again later
      }
      for (const op of batch) {
        try {
          await send([op]);
          queue.splice(queue.indexOf(op), 1);
        } catch (error) {
          if (!error.status) throw error;
          op.tries = (op.tries || 0) + 1;
          if (op.tries < ROUNDS) continue;
          queue.splice(queue.indexOf(op), 1);
          failed.push({
            t: op.t,
            kind: op.kind,
            key: op.key,
            error: lastError,
            at: new Date().toISOString(),
          });
          console.error(
            `[db] ${op.t} ${op.kind}/${op.key} was refused ${ROUNDS} times and is not saved: ${lastError}`,
          );
        }
      }
      if (queue.some((op) => op.tries))
        throw new Error(`The console database refused a save (${lastError}).`);
    }
    lastError = '';
  })();
  try {
    await sending;
    return true;
  } finally {
    sending = null;
  }
}
// What the screens show when changes are not saved: how many wait, which were refused, and the database's last complaint.
export const saveProblem = () => ({
  pending: queue.length,
  refused: failed.length,
  error: lastError,
});
export const pendingWrites = () => queue.length;

// ---- the team (people who may sign in) ----------------------------------------------------------------------------------------
// Online the list lives in the gate's `admins` table; the container never sees password hashes of admins, and may only
// add, remove or re-password MANAGERS (the gate Worker enforces this). On this computer the list is kept in records (kind "team").
const teamCall = async (path, body) => {
  const res = await fetch(
    `${DB_URL()}${path}`,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The team list could not be reached (${res.status}).`);
  return data;
};
// -> { owner: email|'' , team: [{ email, role, added }] }  (online the owner is the first row, role "owner")
export async function teamList() {
  if (CLOUD()) return teamCall('/team');
  return {
    owner: '',
    team: all('team').map(({ key, value }) => ({
      email: key,
      role: value.role,
      added: value.added || '',
    })),
  };
}
export async function teamAdd(email, hash, added, role = 'manager') {
  if (CLOUD()) return teamCall('/team', { op: 'add', email, hash, role });
  if (has('team', email)) throw new Error(`${email} is already on the team.`);
  put('team', email, { role: role === 'admin' ? 'admin' : 'manager', hash, added });
  return { ok: true };
}
export async function teamRemove(email) {
  if (CLOUD()) return teamCall('/team', { op: 'remove', email });
  if (!get('team', email)) throw new Error(`${email} is not on the team.`);
  del('team', email);
  return { ok: true };
}
export async function teamPassword(email, hash) {
  if (CLOUD()) return teamCall('/team', { op: 'password', email, hash });
  const cur = get('team', email);
  if (cur?.role !== 'manager') throw new Error(`${email} is not a manager.`);
  put('team', email, { ...cur, hash });
  return { ok: true };
}

// ---- one-time move of the old file storage into the database ----------------------------------------------------------------
// Reads customers/*.json, _settings.json, _billing.json, <slug>.env.json, <slug>.secret and wrangler.*.toml from `from`,
// puts them in the database, and (for this computer's own folder) moves the old files into customers/_imported/.
export function importLegacy(from, { move = true, rootDir = root } = {}) {
  const read = (item) => {
    try {
      return readFileSync(item, 'utf8');
    } catch {
      return null;
    }
  };
  const putOnce = (kind, key, value) => {
    if (!has(kind, key)) put(kind, key, value);
  };
  let count = 0;
  const moved = [];
  if (existsSync(from))
    for (const item of readdirSync(from)) {
      const entry = join(from, item);
      const text = read(entry);
      if (text === null) continue;
      try {
        if (item === '_settings.json') putOnce('setting', 'main', JSON.parse(text));
        else if (item === '_billing.json') {
          const parse = JSON.parse(text);
          const { invoices = [], ...meta } = parse;
          putOnce('billing', 'meta', { nextInvoice: 1, nextReceipt: 1, ...meta });
          for (const inv of invoices) putOnce('invoice', inv.id, inv);
        } else if (item === '_cloud.json') putOnce('cloud', 'main', JSON.parse(text));
        else if (item.endsWith('.env.json')) putOnce('env', item.slice(0, -9), JSON.parse(text));
        else if (item.endsWith('.secret')) putOnce('secret', item.slice(0, -7), text.trim());
        else if (item.endsWith('.json') && !item.startsWith('_')) {
          const rec = JSON.parse(text);
          if (!rec?.slug) continue;
          putOnce('customer', rec.slug, rec);
        } else continue;
        count++;
        moved.push(item);
      } catch {
        /* a broken old file is left where it is */
      }
    }
  if (existsSync(rootDir))
    for (const item of readdirSync(rootDir).filter((entry) => /^wrangler\..+\.toml$/.test(entry))) {
      const text = read(join(rootDir, item));
      if (text !== null && !has('file', item)) {
        putOnce('file', item, text);
        count++;
      }
    }
  if (move && moved.length && from === dir) {
    const to = join(dir, '_imported');
    mkdirSync(to, { recursive: true });
    for (const item of moved) renameSync(join(from, item), join(to, item));
  }
  return count;
}
