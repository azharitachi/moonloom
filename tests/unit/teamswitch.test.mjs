// node tests/unit/teamswitch.test.mjs : the owner-side switch for the team (Console / CLI) against a real SQLite copy of the table.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { readTeam, writeTeam } from '../../scripts/lib/subscription-core.mjs';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync(new URL('../../db/migrations/0014_team.sql', import.meta.url), 'utf8'));
const db = {
  rows: async (sql) => sqlite.prepare(sql).all(),
  exec: async (sql) => sqlite.exec(sql),
};

let count = 0;
const ok = async (name, fn) => {
  await fn();
  count++;
  console.log('  ok', name);
};

await ok('a store with no row has the team off and no limit', async () =>
  assert.deepEqual(await readTeam(db), { enabled: false, max: 0 }),
);
await ok('switching on with a limit is stored and read back', async () => {
  await writeTeam(db, { enabled: true, max: 5 });
  assert.deepEqual(await readTeam(db), { enabled: true, max: 5 });
});
await ok('writing again replaces the row (one row only)', async () => {
  await writeTeam(db, { enabled: false, max: 0 });
  assert.deepEqual(await readTeam(db), { enabled: false, max: 0 });
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM store_team').get().n, 1);
});
await ok('a store whose table does not exist yet reads as off', async () =>
  assert.deepEqual(
    await readTeam({
      rows: async () => {
        throw new Error('no such table');
      },
    }),
    { enabled: false, max: 0 },
  ),
);
console.log(`${count} team switch checks passed`);
