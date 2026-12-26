// Creates the next numbered migration file in db/migrations.
//
//   node scripts/new-migration.mjs add_courier_notes        ->  db/migrations/0002_add_courier_notes.sql
//
// Then write the change in it, run `node scripts/lock-migrations.mjs` to record its fingerprint, and apply it with
// wrangler d1 migrations apply moonloom --local (D1) or node scripts/migrate.mjs up --pg (Postgres). The same file runs on both.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { helpIfAsked } from './lib/help.mjs';
import { MIGRATIONS_DIR, load } from './lib/migrations.mjs';

helpIfAsked(import.meta.url);

const slug = String(process.argv[2] || '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '');
if (!slug) {
  console.error(
    'Say what the change does, for example: node scripts/new-migration.mjs add_courier_notes',
  );
  process.exit(1);
}
const next = String(load().length + 1).padStart(4, '0');
const name = `${next}_${slug}.sql`;
writeFileSync(
  join(MIGRATIONS_DIR, name),
  `-- ${next}_${slug}: <say in one line what this changes and why>
--
-- Runs once per database, in order, on Cloudflare D1 (SQLite) AND on Postgres. Rules:
--   * One statement ends with ; at the end of a line. No PL/pgSQL blocks, triggers or DO $$ ... $$.
--   * Add a column with its own statement:  ALTER TABLE orders ADD COLUMN note TEXT;   (a NOT NULL column needs a DEFAULT)
--   * New tables and indexes use CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS, like the baseline.
--   * Stick to the types the baseline uses (TEXT, INTEGER). No DROP COLUMN or type changes: add a new column, copy, stop using the old one.
--   * A new table also goes in api/admin/services/store/clearData.js (and scripts/lib/ops/index.mjs COPY_TABLES if a store move should carry it).
--   * Never edit a file after it has been released. Add another one.

`,
);
console.log(`Created db/migrations/${name}`);
