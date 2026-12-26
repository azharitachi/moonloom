// Tests the migration system. Postgres checks run when TEST_PG_URL is set (an empty throwaway database; it is wiped!):
//   TEST_PG_URL=postgres://moon:moon@localhost/moon_mig node tests/unit/migrations.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import * as migrations from '../../scripts/lib/migrations.mjs';
import { connect } from '../../scripts/lib/subscription-core.mjs';

let pass = 0;
const ok = (name) => console.log(`  ok  ${name}`) || pass++;

const sqlite = () => {
  const text = new DatabaseSync(':memory:');
  return {
    kind: 'd1',
    rows: async (query) => text.prepare(query).all(),
    exec: async (query) => text.exec(query),
    close: async () => text.close(),
  };
};
const cols = async (db) => {
  const out = {};
  if (db.kind === 'd1') {
    for (const item of await db.rows(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'d1_migrations'",
    ))
      out[item.name] = (await db.rows(`PRAGMA table_info(${item.name})`))
        .map((entry) => entry.name)
        .sort();
  } else {
    for (const item of await db.rows(
      "SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema='public' AND table_name<>'schema_migrations'",
    ))
      (out[item.t] ||= []).push(item.c);
    for (const key in out) out[key].sort();
  }
  return out;
};
const dirWith = (...extra) => {
  const currentMkdtempSync = mkdtempSync(join(tmpdir(), 'mig-'));
  for (const item of migrations.load())
    copyFileSync(join(migrations.MIGRATIONS_DIR, item.name), join(currentMkdtempSync, item.name)); // every real file, then the test ones on top
  for (const [number, sql] of extra) writeFileSync(join(currentMkdtempSync, number), sql);
  return currentMkdtempSync;
};

// files
const files = migrations.load();
const num = (number) => String(files.length + number).padStart(4, '0'); // the next free numbers, whatever has been released
assert.equal(files[0].name, '0001_baseline.sql');
ok('migration files are named and numbered in order');
assert.throws(() => migrations.load(dirWith([`${num(2)}_x.sql`, 'select 1;'])), /no gap/);
assert.throws(() => migrations.load(dirWith(['Bad Name.sql', 'select 1;'])), /must be named/);
ok('a gap or a bad name is refused');
const lock = spawnSync('node', ['scripts/lock-migrations.mjs', '--check'], { encoding: 'utf8' });
assert.equal(lock.status, 0, lock.stderr);
ok('every file matches checksums.json (run node scripts/lock-migrations.mjs after adding one)');

const ALTER = [
  `${num(1)}_add_note.sql`,
  'ALTER TABLE orders ADD COLUMN test_note TEXT;\nALTER TABLE orders ADD COLUMN test_flag INTEGER NOT NULL DEFAULT 0;\n',
];

// sqlite (same dialect as D1)
{
  const db = sqlite();
  const ran = await migrations.migrate(db);
  assert.deepEqual(
    ran,
    files.map((file) => file.name),
  );
  assert.deepEqual(await migrations.migrate(db), []);
  ok('sqlite: baseline applies, second run does nothing');
  const currentDirWith = dirWith(ALTER);
  assert.deepEqual(await migrations.migrate(db, { dir: currentDirWith }), [
    `${num(1)}_add_note.sql`,
  ]);
  assert.ok((await cols(db)).orders.includes('test_note'));
  ok('sqlite: a new file adds its columns to an existing table');
  const bad = dirWith(ALTER, [
    `${num(2)}_bad.sql`,
    'ALTER TABLE orders ADD COLUMN ok_col TEXT;\nSELECT * FROM missing_table;\n',
  ]);
  await assert.rejects(migrations.migrate(db, { dir: bad }), new RegExp(`${num(2)}_bad`));
  assert.equal(
    (await db.rows(`SELECT name FROM d1_migrations WHERE name LIKE '${num(2)}%'`)).length,
    0,
  );
  ok('sqlite: a failing file is not recorded');
  // legacy: baseline applied by hand, no tracking table
  const legacy = sqlite();
  await legacy.exec(readFileSync(join(migrations.MIGRATIONS_DIR, '0001_baseline.sql'), 'utf8'));
  assert.deepEqual(
    await migrations.migrate(legacy),
    files.map((file) => file.name),
  );
  const fresh = sqlite();
  await migrations.migrate(fresh);
  assert.deepEqual(await cols(legacy), await cols(fresh));
  ok('sqlite: a database made by the old single file is adopted');
}

// postgres
if (!process.env.TEST_PG_URL) console.log('  --  postgres checks skipped (set TEST_PG_URL)');
else {
  const pg = await connect({ driver: 'pg', databaseUrl: process.env.TEST_PG_URL });
  const wipe = async () => pg.exec('DROP SCHEMA public CASCADE;\nCREATE SCHEMA public;\n');
  await wipe();
  assert.deepEqual(
    await migrations.migrate(pg),
    files.map((file) => file.name),
  );
  assert.deepEqual(await migrations.migrate(pg), []);
  ok('postgres: baseline applies, second run does nothing');
  const lite = sqlite();
  await migrations.migrate(lite);
  assert.deepEqual(await cols(pg), await cols(lite));
  ok('postgres and sqlite end up with the same tables and columns');
  const currentDirWith = dirWith(ALTER);
  assert.deepEqual(await migrations.migrate(pg, { dir: currentDirWith }), [
    `${num(1)}_add_note.sql`,
  ]);
  assert.ok((await cols(pg)).orders.includes('test_flag'));
  ok('postgres: a new file adds its columns to an existing table');
  const bad = dirWith(ALTER, [
    `${num(2)}_bad.sql`,
    'ALTER TABLE orders ADD COLUMN ok_col TEXT;\nSELECT * FROM missing_table;\n',
  ]);
  await assert.rejects(migrations.migrate(pg, { dir: bad }), /rolled back/);
  assert.ok(!(await cols(pg)).orders.includes('ok_col'));
  assert.equal(
    (await pg.rows(`SELECT 1 FROM schema_migrations WHERE name LIKE '${num(2)}%'`)).length,
    0,
  );
  ok('postgres: a failing file is rolled back completely');
  const edited = dirWith([`${num(1)}_add_note.sql`, `${ALTER[1]}-- edited\n`]);
  await assert.rejects(migrations.migrate(pg, { dir: edited }), /edited after it ran/);
  ok('postgres: an edited, already-run file is refused');
  await assert.rejects(migrations.migrate(pg), /does not have/);
  assert.deepEqual(
    await migrations.migrate(pg),
    files.map((file) => file.name),
  );
  await wipe();
  await pg.exec(readFileSync(join(migrations.MIGRATIONS_DIR, '0001_baseline.sql'), 'utf8'));
  assert.deepEqual(await migrations.migrate(pg), ['0001_baseline.sql']);
  ok('postgres: a database made by the old single file is adopted');
  await pg.close();
}
console.log(`${pass} migration checks passed`);
