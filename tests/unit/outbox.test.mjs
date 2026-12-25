// The shared outbox (api/services/outbox): idempotent enqueue, locking, backoff, giving up, rewinding, rejecting, dismissing.
// Runs on an in-memory SQLite with the real authority_invoices table from the migrations.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  createOutbox,
  posted,
  reject,
  retry,
  SetupError,
} from '../../api/shared/services/outbox/index.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(
  readFileSync(
    new URL('../../db/migrations/0003_authority_connectors.sql', import.meta.url),
    'utf8',
  ),
);
const db = {
  run: async (query, item = []) => ({
    changes: Number(sqlite.prepare(query).run(...item).changes),
  }),
  first: async (query, item = []) => sqlite.prepare(query).get(...item) || null,
  all: async (query, item = []) => sqlite.prepare(query).all(...item),
};
let count = 0;
const callback = async (name, fn) => {
  await fn();
  count += 1;
  console.log('  ok', name);
};
let calls = 0;
let next = () => posted({ invoice_number: 'N-1' });
const box = createOutbox({
  table: 'authority_invoices',
  name: 'test',
  giveUp: 3,
  process: async () => {
    calls += 1;
    return next();
  },
});
let seq = 0;
const add = (extra = {}) =>
  box.enqueue(db, {
    kind: 'sale',
    refId: `r${(seq += 1)}`,
    orderId: 'o',
    branchId: null,
    env: 'mock',
    extra: { authority: 'pra', ...extra },
  });
const quiet = console.error;

await callback('enqueue is idempotent: the same sale is one row', async () => {
  const value = await add();
  const again = await box.enqueue(db, {
    kind: 'sale',
    refId: 'r1',
    orderId: 'o',
    env: 'mock',
    extra: { authority: 'pra' },
  });
  assert.equal(value.id, again.id);
  assert.equal((await db.all('SELECT id FROM authority_invoices')).length, 1);
});
await callback('a send that works is saved as posted with its fields', async () => {
  const result = await add();
  const out = await box.attempt(db, {}, result.id);
  assert.equal(out.status, 'posted');
  assert.equal(out.invoice_number, 'N-1');
  assert.ok(out.posted_at);
  assert.equal(out.locked_until, null);
});
await callback('a posted invoice is never sent again', async () => {
  const before = calls;
  const row = await db.first("SELECT id FROM authority_invoices WHERE status = 'posted' LIMIT 1");
  await box.attempt(db, {}, row.id);
  await box.attempt(db, {}, row.id, { force: true });
  assert.equal(calls, before);
});
await callback('two workers at once send once (the lock)', async () => {
  const result = await add();
  const before = calls;
  await Promise.all([box.attempt(db, {}, result.id), box.attempt(db, {}, result.id)]);
  assert.equal(calls - before, 1);
});
await callback('a temporary failure waits and backs off; the attempt is counted', async () => {
  const result = await add();
  next = () => retry('down', { usin: 'U1' });
  const out = await box.attempt(db, {}, result.id);
  assert.equal(out.status, 'pending');
  assert.equal(out.attempts, 1);
  assert.equal(out.error, 'down');
  assert.equal(out.usin, 'U1');
  assert.ok(Date.parse(out.next_try_at) > Date.now());
});
await callback('rewind: waiting on something else does not use up attempts', async () => {
  const result = await add();
  next = () => retry('waiting for the sale', {}, { rewind: true });
  await box.attempt(db, {}, result.id);
  assert.equal((await box.attempt(db, {}, result.id, { force: true })).attempts, 0);
});
await callback('after giveUp attempts it is rejected, with a clear message', async () => {
  const result = await add();
  next = () => retry('still down');
  let out;
  for (let index = 0; index < 3; index += 1) {
    await db.run('UPDATE authority_invoices SET next_try_at = NULL WHERE id = ?', [result.id]);
    out = await box.attempt(db, {}, result.id);
  }
  assert.equal(out.status, 'rejected');
  assert.match(out.error, /too long/);
});
await callback(
  'a rejection keeps the reason; Retry (force) tries a rejected one again',
  async () => {
    const result = await add();
    next = () => reject('107', 'duplicate', { usin: 'U2' });
    assert.equal((await box.attempt(db, {}, result.id)).status, 'rejected');
    assert.equal(
      (await db.first('SELECT error_code FROM authority_invoices WHERE id = ?', [result.id]))
        .error_code,
      '107',
    );
    assert.equal((await box.attempt(db, {}, result.id)).attempts, 1, 'not retried without force');
    next = () => posted({ invoice_number: 'N-2' });
    assert.equal((await box.attempt(db, {}, result.id, { force: true })).status, 'posted');
  },
);
await callback(
  'a SetupError is a rejection the owner can fix; any other error is retried, not lost',
  async () => {
    const value = await add();
    next = () => {
      throw new SetupError('Add the token');
    };
    const out = await box.attempt(db, {}, value.id);
    assert.equal([out.status, out.error_code, out.error].join('|'), 'rejected|setup|Add the token');
    const other = await add();
    next = () => {
      throw new TypeError('boom');
    };
    console.error = () => {}; // the outbox logs the bug
    const o2 = await box.attempt(db, {}, other.id);
    console.error = quiet;
    assert.equal(o2.status, 'pending');
    assert.match(o2.error, /our side/);
  },
);
await callback('flushDue sends only what is due; retryAll, counts and dismiss', async () => {
  next = () => posted({ invoice_number: 'N-3', total: 100, tax: 10 });
  await db.run(
    "UPDATE authority_invoices SET status = 'pending', next_try_at = ?, attempts = 0 WHERE status = 'pending'",
    [new Date(Date.now() + 3600000).toISOString()],
  );
  const dueRow = await add();
  const flushDue = await box.flushDue(db, {}, 50);
  assert.equal(flushDue.tried, 1, 'only the one that is due');
  assert.equal(
    (await db.first('SELECT status FROM authority_invoices WHERE id = ?', [dueRow.id])).status,
    'posted',
  );
  const counts = await box.counts(db);
  assert.ok(counts.posted > 0 && counts.rejected > 0);
  const rej = await db.first("SELECT id FROM authority_invoices WHERE status = 'rejected' LIMIT 1");
  assert.equal(await box.dismiss(db, rej.id), true);
  assert.equal(await box.dismiss(db, rej.id), false, 'only a rejected one can be dismissed');
  assert.ok((await box.counts(db)).dismissed >= 1);
  const all = await box.retryAll(db, {});
  assert.ok(all.tried >= 1);
});
await callback('a table name that is not ours is refused (it is part of the SQL)', () => {
  assert.throws(() => createOutbox({ table: 'x; DROP TABLE y', name: 'bad', process: () => {} }));
});
console.log(`${count} passed`);
