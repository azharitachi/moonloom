// The Console's "open the admin" and "history" calls: each is ONE database round trip (starting wrangler takes seconds), and they
// do the right thing on SQLite and on Postgres. A fake connection stands in for wrangler and runs the SQL on the real engines.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PGlite } from '@electric-sql/pglite';
import { openAsAdminOn, historyOn } from '../../scripts/lib/ops/features.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

const SCHEMA = `CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, role TEXT, created_at TEXT);
CREATE TABLE subscription_log (id TEXT PRIMARY KEY, at TEXT, action TEXT, expires_at TEXT, note TEXT);`;
const USERS = `INSERT INTO users VALUES ('u1','first@shop.test','admin','2026-01-01'), ('u2','Boss@Shop.test','admin','2026-02-01'), ('u3','staff@shop.test','staff','2026-01-01')`;

const engines = {
  sqlite: async () => {
    const database = new DatabaseSync(':memory:');
    database.exec(SCHEMA);
    return {
      calls: 0,
      raw: (sql) => database.exec(sql),
      rows: async (sql) => database.prepare(sql).all(),
      async rowsMany(sqls) {
        this.calls += 1;
        return sqls.map((sql) =>
          /^\s*select/i.test(sql) ? database.prepare(sql).all() : (database.exec(sql), []),
        );
      },
      close() {},
    };
  },
  postgres: async () => {
    const database = new PGlite();
    await database.exec(SCHEMA);
    return {
      calls: 0,
      raw: (sql) => database.exec(sql),
      rows: async (sql) => (await database.query(sql)).rows,
      async rowsMany(sqls) {
        this.calls += 1;
        const out = [];
        for (const sql of sqls) out.push((await database.query(sql)).rows);
        return out;
      },
      close() {},
    };
  },
};

for (const [name, make] of Object.entries(engines)) {
  const conn = await make();
  await conn.raw(USERS);
  const stored = () => conn.rows('SELECT * FROM impersonation_codes');

  const first = await openAsAdminOn(conn, { adminEmail: 'boss@shop.test' }, 'Azhar');
  const [row] = await stored();
  assert.equal(conn.calls, 1);
  assert.equal(first.by, 'Support: Azhar');
  assert.equal(row.user_id, 'u2');
  assert.equal(row.code_hash, createHash('sha256').update(first.code).digest('hex'));
  assert.notEqual(row.code_hash, first.code);
  assert.ok(row.expires_at > new Date().toISOString());
  ok(`${name}: one database call stores the code (hash only) for the admin named on the record`);

  const second = await openAsAdminOn(conn, { adminEmail: 'someone-else@x.test' }, 'Azhar');
  assert.equal((await stored()).find((item) => item.code_hash !== row.code_hash).user_id, 'u1');
  assert.notEqual(second.code, first.code);
  ok(`${name}: without a match it uses the first admin; staff are never chosen`);

  await conn.raw(
    `INSERT INTO impersonation_codes VALUES ('old','u1','x','2020-01-01T00:00:00.000Z',NULL)`,
  );
  await openAsAdminOn(conn, {}, 'Azhar');
  assert.ok(!(await stored()).some((item) => item.code_hash === 'old'));
  ok(`${name}: codes that expired long ago are cleared`);

  const empty = await make();
  await empty.raw(`INSERT INTO users VALUES ('u3','staff@shop.test','staff','2026-01-01')`);
  await assert.rejects(openAsAdminOn(empty, {}, 'Azhar'), /no admin login/);
  ok(`${name}: a store with no admin says so`);

  await conn.raw(
    `INSERT INTO subscription_log VALUES ('a','2026-01-01','start',NULL,'n'), ('b','2026-03-01','extend',NULL,'m')`,
  );
  assert.deepEqual(
    (await historyOn(conn)).map((item) => item.at),
    ['2026-03-01', '2026-01-01'],
  );
  const bare = await make();
  await bare.raw('DROP TABLE subscription_log');
  assert.deepEqual(await historyOn(bare), []);
  ok(`${name}: history is newest first and empty for a store without a log`);
}

console.log(`${count} checks passed`);
