// node tests/unit/rollback.test.mjs : the rollback steps, with a pretend wrangler (nothing goes online).
import assert from 'node:assert/strict';
import {
  bookmarkOf,
  describeRollback,
  liveVersionId,
  rollBack,
  snapshot,
} from '../../console/server/lib/rollback.mjs';

let count = 0;
const ok = (match) => console.log(`  ok ${++count} ${match}`);
const WARN = '▲ [WARNING] Proxy environment variables detected.\n\n';
const deployments = (items) => WARN + JSON.stringify(items);
const BM = '00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683';

// the live version is the newest deployment's, whatever order they come in
assert.equal(
  liveVersionId(
    deployments([
      { created_on: '2026-11-20T10:00:00Z', versions: [{ version_id: 'old', percentage: 100 }] },
      { created_on: '2026-11-26T10:00:00Z', versions: [{ version_id: 'new', percentage: 100 }] },
    ]),
  ),
  'new',
);
assert.equal(liveVersionId('nothing useful'), '');
ok('reads the version that is live now from the wrangler output');
assert.equal(bookmarkOf(WARN + JSON.stringify({ bookmark: BM, timestamp: 'x' })), BM);
assert.equal(bookmarkOf(`The current bookmark is '${BM}'`), BM);
assert.equal(bookmarkOf('nothing'), '');
ok('reads the database bookmark from JSON or plain text');

const fake = (answers = {}) => {
  const calls = [];
  const exec = async (cmd, args, opts = {}) => {
    calls.push({ args: args.join(' '), input: opts.input });
    const key = Object.keys(answers).find((name) => args.join(' ').includes(name));
    if (key && answers[key] instanceof Error) throw answers[key];
    return key ? answers[key] : '';
  };
  return { calls, exec };
};

// noting the state before an update
{
  const currentFake = fake({
    'deployments list': deployments([
      { created_on: '2026-11-26', versions: [{ version_id: 'v-before', percentage: 100 }] },
    ]),
    'time-travel info': JSON.stringify({ bookmark: BM }),
  });
  const currentSnapshot = await snapshot({
    config: 'wrangler.acme.toml',
    d1Name: 'acme',
    driver: 'd1',
    exec: currentFake.exec,
  });
  assert.equal(currentSnapshot.workerVersionId, 'v-before');
  assert.equal(currentSnapshot.bookmark, BM);
  assert.ok(currentFake.calls.every((call) => call.args.includes('-c wrangler.acme.toml')));
  const pg = fake({
    'deployments list': deployments([
      { created_on: '1', versions: [{ version_id: 'p', percentage: 100 }] },
    ]),
  });
  const sp = await snapshot({ config: 'c.toml', d1Name: 'x', driver: 'pg', exec: pg.exec });
  assert.equal(sp.bookmark, '');
  assert.ok(
    !pg.calls.some((call) => call.args.includes('time-travel')),
    'no D1 call for a Postgres store',
  );
  ok('notes the live version and the D1 bookmark; a Postgres store gets no database bookmark');
}
// a failing wrangler never stops an update
{
  const currentFake = fake({
    'deployments list': new Error('not logged in'),
    'time-travel': new Error('nope'),
  });
  const lines = [];
  const currentSnapshot = await snapshot({
    config: 'c.toml',
    d1Name: 'x',
    driver: 'd1',
    exec: currentFake.exec,
    log: (line) => lines.push(line),
  });
  assert.equal(currentSnapshot.workerVersionId, '');
  assert.equal(
    describeRollback({ ...currentSnapshot, fromVersion: '1.0.0' }).canRollBackShop,
    false,
  );
  ok('a failed snapshot does not throw, and the store is shown as not roll-back-able');
}

const object = {
  workerVersionId: 'v-before',
  bookmark: BM,
  driver: 'd1',
  d1Name: 'acme',
  fromVersion: '1.1.0',
  toVersion: '1.2.0',
  at: '2026-11-27T04:00:00Z',
};
assert.deepEqual(describeRollback(object), {
  fromVersion: '1.1.0',
  toVersion: '1.2.0',
  at: object.at,
  canRestoreDatabase: true,
  canRollBackShop: true,
  driver: 'd1',
  where: null,
});
assert.equal(describeRollback(null), null);
assert.equal(describeRollback({ ...object, driver: 'pg' }).canRestoreDatabase, false);
ok('says what can be rolled back');

// shop only: one wrangler rollback, data untouched
{
  const currentFake = fake();
  const res = await rollBack({ r: object, config: 'c.toml', exec: currentFake.exec });
  assert.equal(currentFake.calls.length, 1);
  assert.match(
    currentFake.calls[0].args,
    /^wrangler rollback v-before -c c\.toml --message .* --yes$/,
  );
  assert.equal(res.restoredDatabase, false);
  ok('rolling back the shop runs one wrangler rollback to the noted version and touches no data');
}
// shop and database: the shop first, then the restore
{
  const currentFake = fake({
    'time-travel restore': `Restored. The previous bookmark was '00000099-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891999'`,
  });
  const res = await rollBack({
    r: object,
    config: 'c.toml',
    database: true,
    exec: currentFake.exec,
  });
  assert.equal(currentFake.calls.length, 2);
  assert.match(currentFake.calls[0].args, /^wrangler rollback/);
  assert.match(
    currentFake.calls[1].args,
    new RegExp(`^wrangler d1 time-travel restore acme --bookmark ${BM}`),
  );
  assert.equal(currentFake.calls[1].input, 'y\n');
  assert.equal(res.restoredDatabase, true);
  assert.match(res.undoBookmark, /^00000099/);
  ok(
    'with the database: the shop goes back first, then the restore, and the undo bookmark is kept',
  );
}
// refusals
await assert.rejects(rollBack({ r: null, config: 'c', exec: fake().exec }), /no earlier update/);
await assert.rejects(
  rollBack({ r: { ...object, workerVersionId: '' }, config: 'c', exec: fake().exec }),
  /was not noted/,
);
await assert.rejects(
  rollBack({ r: { ...object, bookmark: '' }, config: 'c', database: true, exec: fake().exec }),
  /cannot be restored/,
);
{
  const currentFake = fake();
  await assert.rejects(
    rollBack({
      r: { ...object, driver: 'pg', bookmark: '' },
      config: 'c',
      database: true,
      exec: currentFake.exec,
    }),
    /Neon/,
  );
  assert.equal(currentFake.calls.length, 0, 'nothing ran before the refusal');
}
ok(
  'refuses when there is nothing to go back to, and runs nothing when the database cannot be restored',
);
// a Postgres store: the shop goes back, the database is never restored from here
{
  const pgR = {
    ...object,
    driver: 'pg',
    bookmark: '',
    where: { project: 'proj', branchName: 'main', database: 'acme', at: '2026-11-28T16:05:00Z' },
  };
  assert.equal(describeRollback(pgR).canRestoreDatabase, false);
  assert.equal(describeRollback(pgR).where.branchName, 'main');
  const currentFake = fake();
  await assert.rejects(
    rollBack({ r: pgR, config: 'c', database: true, exec: currentFake.exec }),
    /Neon/,
  );
  assert.equal(currentFake.calls.length, 0, 'nothing ran before the refusal');
  const item = fake();
  const only = await rollBack({ r: pgR, config: 'c', exec: item.exec });
  assert.equal(only.restoredDatabase, false);
  assert.ok(
    item.calls.some((call) => call.args.includes('rollback')),
    'the shop itself goes back',
  );
}
ok(
  'a Postgres store: the shop can be rolled back; the database is left to Neon and where to restore is noted',
);
// a failing rollback of the shop stops before the database is touched
{
  const currentFake = fake({ 'wrangler rollback': new Error('Worker not found') });
  await assert.rejects(
    rollBack({ r: object, config: 'c', database: true, exec: currentFake.exec }),
    /Worker not found/,
  );
  assert.ok(
    !currentFake.calls.some((call) => call.args.includes('time-travel')),
    'the database is not restored if the shop could not be rolled back',
  );
  ok('if the shop cannot be rolled back, the database is left alone');
}
console.log(`${count} rollback checks passed`);
