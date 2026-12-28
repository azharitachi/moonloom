// Versioned database migrations, one runner for Cloudflare D1 (SQLite) and Postgres.
//
// Files live in db/migrations as NNNN_what_it_does.sql (0001, 0002, ...). A database remembers which ones it has run:
//   D1       table d1_migrations      the same table and file names `wrangler d1 migrations apply` uses, so the two always agree
//   Postgres table schema_migrations  name, checksum, applied_at
// Only the files a database has not run yet are run, oldest first, and each file runs in one transaction together with the line
// that records it: a file that fails changes nothing and is tried again next time.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'db',
  'migrations',
);
const NAME = /^(\d{4})_[a-z0-9]+(?:_[a-z0-9]+)*\.sql$/;
export const checksum = (sql) =>
  createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');

// Every migration file, oldest first. Refuses a folder that is not numbered 0001, 0002, ... with no gap or repeat.
export function load(dir = MIGRATIONS_DIR) {
  if (!existsSync(dir)) throw new Error(`Migrations folder not found: ${dir}`);
  const files = readdirSync(dir)
    .filter((item) => item.endsWith('.sql'))
    .sort();
  const out = files.map((file, index) => {
    const match = NAME.exec(file);
    if (!match)
      throw new Error(
        `Migration "${file}" must be named NNNN_what_it_does.sql (lower case, digits and underscores).`,
      );
    if (Number(match[1]) !== index + 1)
      throw new Error(
        `Migration numbers must run 0001, 0002, ... with no gap or repeat: expected ${String(index + 1).padStart(4, '0')}, found ${file}.`,
      );
    const sql = readFileSync(join(dir, file), 'utf8');
    return { name: file, version: index + 1, sql, checksum: checksum(sql) };
  });
  if (!out.length) throw new Error(`No migration files in ${dir}.`);
  return out;
}

// db = what scripts/lib/subscription-core.mjs connect() returns: { kind: 'pg' | 'd1', rows(sql), exec(sql) }.
const TRACK = {
  d1: {
    create:
      'CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP);',
    list: 'SELECT name FROM d1_migrations ORDER BY id',
    record: (match) => `INSERT INTO d1_migrations (name) VALUES ('${match.name}');`,
  },
  pg: {
    create:
      'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL);',
    list: 'SELECT name, checksum FROM schema_migrations ORDER BY name',
    record: (match) =>
      `INSERT INTO schema_migrations (name, checksum, applied_at) VALUES ('${match.name}', '${match.checksum}', '${new Date().toISOString()}');`,
  },
};
// the question that lists what a database has already run (the Console asks it together with its other status questions)
export const trackList = (kind) => TRACK[kind]?.list || '';
const track = (db) => {
  const text = TRACK[db.kind];
  if (!text) throw new Error('This database connection does not say whether it is D1 or Postgres.');
  return text;
};

// { applied: [name], pending: [migration], changed: [name] }. `changed` = a file edited after Postgres ran it (D1 does not keep a checksum).
export async function status(db, { dir } = {}) {
  const currentTrack = track(db);
  await db.exec(currentTrack.create);
  const files = load(dir);
  const done = await db.rows(currentTrack.list);
  const have = new Map(done.map((item) => [item.name, item.checksum]));
  const known = new Set(files.map((file) => file.name));
  const unknown = done.map((item) => item.name).filter((item) => !known.has(item));
  if (unknown.length)
    throw new Error(
      `This database has run migrations this code does not have (${unknown.join(', ')}). Update the code before migrating.`,
    );
  return {
    applied: files.filter((file) => have.has(file.name)).map((file) => file.name),
    pending: files.filter((file) => !have.has(file.name)),
    changed: files
      .filter((file) => have.get(file.name) && have.get(file.name) !== file.checksum)
      .map((file) => file.name),
  };
}

// Runs what is pending. Returns the names it ran.
export async function migrate(db, { log = () => {}, dir } = {}) {
  const currentStatus = await status(db, { dir });
  if (currentStatus.changed.length)
    throw new Error(
      `${currentStatus.changed.join(', ')} was edited after it ran on this database. Never edit a migration that has run: add a new file instead.`,
    );
  const ran = [];
  for (const item of currentStatus.pending) {
    log(`Running migration ${item.name}`);
    const body = `${item.sql.trimEnd()}\n${track(db).record(item)}\n`;
    if (db.kind === 'pg') {
      // BEGIN ... COMMIT go to the same connection as the statements between them
      try {
        await db.exec(`BEGIN;\n${body}COMMIT;\n`);
      } catch (error) {
        await db.exec('ROLLBACK;').catch(() => {});
        throw new Error(`Migration ${item.name} failed and was rolled back: ${error.message}`);
      }
    } else {
      // D1 runs a file as one atomic batch
      try {
        await db.exec(body);
      } catch (error) {
        throw new Error(`Migration ${item.name} failed: ${error.message}`);
      }
    }
    ran.push(item.name);
  }
  if (!ran.length) log('Database is up to date.');
  return ran;
}
