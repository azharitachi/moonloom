// Time slots: the weekly pattern, what a shopper can still book, the limit per slot, and the guard that stops two shoppers taking the last place.
// Uses a real SQLite database with the real migration.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import * as slots from '../../api/shared/services/slots/index.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(
  readFileSync('db/migrations/0020_time_slots.sql', 'utf8').replace(
    /REFERENCES orders\(id\) ON DELETE CASCADE/,
    '',
  ),
);
sqlite.exec(`CREATE TABLE orders (id TEXT PRIMARY KEY, order_number TEXT, customer_name TEXT, city TEXT, total INTEGER, status TEXT, created_at TEXT);
  CREATE TABLE pos_guard (k TEXT PRIMARY KEY);`);
const db = {
  all: async (sql, args = []) => sqlite.prepare(sql).all(...args),
  first: async (sql, args = []) => sqlite.prepare(sql).get(...args) ?? null,
  run: async (sql, args = []) => sqlite.prepare(sql).run(...args),
  batch: async (list) => {
    sqlite.exec('BEGIN');
    try {
      for (const [sql, args = []] of list) sqlite.prepare(sql).run(...args);
      sqlite.exec('COMMIT');
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  },
};
const ok = (text) => console.log(`  ✓ ${text}`);
const refused = (fn, match) => assert.rejects(fn, (error) => match.test(error.message));

// Thursday 10 December 2026, 10:00 in Karachi (05:00 UTC)
const at = new Date('2026-12-10T05:00:00Z');
const week = [
  { day: 4, start: '09:00', end: '11:00', capacity: 2 },
  { day: 4, start: '11:00', end: '13:00', capacity: 2 },
  { day: 4, start: '15:00', end: '17:00', capacity: 0 },
  { day: 5, start: '09:00', end: '11:00', capacity: 1 },
];
const setup = {
  enabled: true,
  required: true,
  lead_minutes: 120,
  days_ahead: 3,
  timezone: 'Asia/Karachi',
  windows: week,
  closed: [],
};

// ---- the rules the owner types
assert.equal((await slots.getConfig(db)).enabled, false);
ok('a store that never set slots up has them off');
// the service provider switches the feature on; the store cannot do it from its own admin
await refused(() => slots.saveConfig(db, setup), /not part of your plan/);
ok('a store cannot save its setup until the service provider switches slots on');
await db.run("INSERT INTO store_slots (id, enabled, updated_at) VALUES (1, 1, 'now')");
const empty = await slots.saveConfig(db, { ...setup, enabled: false, windows: [] });
assert.equal(empty.enabled, true, 'saving never changes the switch');
assert.equal(slots.isLive(empty), false);
assert.deepEqual(await slots.forShopper(db), { enabled: false });
ok('switched on with no slots: shoppers are not asked for a time');
await refused(
  () =>
    slots.saveConfig(db, {
      ...setup,
      windows: [{ day: 4, start: '11:00', end: '09:00', capacity: 1 }],
    }),
  /end after it starts/,
);
await refused(
  () =>
    slots.saveConfig(db, {
      ...setup,
      windows: [week[0], { day: 4, start: '10:00', end: '12:00', capacity: 1 }],
    }),
  /overlap/,
);
await refused(() => slots.saveConfig(db, { ...setup, timezone: 'Mars/Base' }), /time zone/i);
await refused(
  () => slots.saveConfig(db, { ...setup, windows: [{ ...week[0], capacity: -1 }] }),
  /Orders per slot/,
);
ok('slots that end before they start, overlap, or have a bad limit or zone are refused');
const saved = await slots.saveConfig(db, setup);
assert.equal(saved.windows.length, 4);
ok('a good week is saved');

// ---- what a shopper sees: 10:00 now, two hours of notice -> the 9–11 slot of today is gone, 11:00 is the first that is far enough ahead
let days = await slots.available(db, saved, at);
assert.deepEqual(
  days.map((item) => item.day),
  ['2026-12-10', '2026-12-11'],
);
assert.deepEqual(
  days[0].slots.map((item) => item.start),
  ['15:00'],
);
ok(
  'a slot that starts sooner than the notice is not offered (11:00 is only 1 hour away, 15:00 is fine)',
);
assert.deepEqual(
  days[1].slots.map((item) => item.start),
  ['09:00'],
);
ok('days without slots (Saturday here) are left out, and only the days_ahead window is shown');
const early = await slots.available(db, saved, new Date('2026-12-10T02:00:00Z')); // 07:00
assert.deepEqual(
  early[0].slots.map((item) => item.start),
  ['09:00', '11:00', '15:00'],
);
ok('earlier in the day more of today is open');
await slots.saveConfig(db, { ...setup, closed: ['2026-12-11'] });
assert.deepEqual(
  (await slots.available(db, await slots.getConfig(db), at)).map((item) => item.day),
  ['2026-12-10'],
);
await slots.saveConfig(db, setup);
ok('a day off disappears');

// ---- booking, limits and the guard
const order = (id, status = 'pending') =>
  sqlite
    .prepare("INSERT INTO orders VALUES (?, ?, 'Sara', 'Lahore', 1000, ?, '2026-12-10')")
    .run(id, `ML-${id}`, status);
const book = async (id, choice) => {
  const slot = await slots.choose(db, choice, at);
  order(id);
  await db.batch([...slots.guardStatements(slot), slots.rowStatement(id, slot)]);
  return slot;
};
await refused(() => slots.choose(db, null, at), /Choose a delivery time/);
await refused(
  () => slots.choose(db, { day: '2026-12-10', start: '09:00' }, at),
  /no longer available/,
);
ok('a slot is required when the store asks for one, and one that is too soon cannot be booked');
await book('1', { day: '2026-12-11', start: '09:00' });
await refused(() => slots.choose(db, { day: '2026-12-11', start: '09:00' }, at), /just been taken/);
ok('a slot with a limit of 1 is full after one order');
// two shoppers chose the last place at the same moment: both passed choose(), only the first order is saved
sqlite.prepare('DELETE FROM pos_guard').run();
const second = { day: '2026-12-11', start: '09:00', capacity: 1 };
order('2');
await assert.rejects(() =>
  db.batch([...slots.guardStatements(second), slots.rowStatement('2', second)]),
);
assert.equal(
  sqlite.prepare("SELECT COUNT(*) n FROM order_slots WHERE day = '2026-12-11'").get().n,
  1,
);
ok('the guard stops a second order from taking the last place');
sqlite.prepare("UPDATE orders SET status = 'cancelled' WHERE id = '1'").run();
assert.equal((await slots.available(db, saved, at))[1].slots[0].full, false);
ok('cancelling an order frees its place');
await book('3', { day: '2026-12-10', start: '15:00' });
await book('4', { day: '2026-12-10', start: '15:00' });
await book('5', { day: '2026-12-10', start: '15:00' });
assert.equal((await slots.available(db, saved, at))[0].slots[0].left, null);
ok('a slot with no limit never fills');

// ---- the optional store and the owner's schedule
await slots.saveConfig(db, { ...setup, required: false });
assert.equal(await slots.choose(db, null, at), null);
ok('when slots are optional, no choice is fine');
const plan = await slots.schedule(db, 2, at);
assert.equal(plan.days[0].slots.find((item) => item.start === '15:00').orders.length, 3);
assert.equal(plan.days[1].slots[0].orders.length, 0);
ok('the schedule lists the orders in each slot (cancelled ones are not counted)');

const shopper = await slots.forShopper(db);
assert.ok(shopper.today && !JSON.stringify(shopper).includes('capacity'));
ok('what shoppers get has no capacity numbers, only "left" and "full"');
console.log('slots: all checks passed');
