// Appointments (api/shared/services/appointments): free times, booking, the no-double-booking rule, cancelling with a late fee,
// who came, moving a booking, time off, and reminders. Runs on an in-memory SQLite with every real migration.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as admin from '../../api/shared/services/appointments/admin.js';
import * as booking from '../../api/shared/services/appointments/booking.js';
import { getConfig, saveConfig } from '../../api/shared/services/appointments/config.js';
import * as providers from '../../api/shared/services/appointments/providers.js';
import { sendDue } from '../../api/shared/services/appointments/reminders.js';
import { freeTimes } from '../../api/shared/services/appointments/availability.js';
import { instantOf, localNow } from '../../api/shared/services/appointments/time.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys = ON');
const dir = new URL('../../db/migrations/', import.meta.url);
for (const file of readdirSync(dir)
  .filter((name) => name.endsWith('.sql'))
  .sort())
  sqlite.exec(readFileSync(new URL(file, dir), 'utf8'));
const run = (query, item = []) => sqlite.prepare(query).run(...item);
const db = {
  run: async (query, item = []) => ({ changes: Number(run(query, item).changes) }),
  first: async (query, item = []) => sqlite.prepare(query).get(...item) || null,
  all: async (query, item = []) => sqlite.prepare(query).all(...item),
  batch: async (statements) => {
    sqlite.exec('BEGIN');
    try {
      for (const [query, item] of statements) run(query, item);
      sqlite.exec('COMMIT');
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  },
};
const rejects = async (promise, part) =>
  assert.rejects(promise, (problem) => new RegExp(part, 'i').test(problem.message));
let count = 0;
const check = async (name, fn) => {
  await fn();
  count += 1;
  console.log(`  ok  ${name}`);
};

// ---- a salon: one service, two people ----------------------------------------------------------------------------------------------
run("INSERT INTO categories (id, name, slug) VALUES ('c1', 'Hair', 'hair')");
run(
  `INSERT INTO products (id, category_id, name, slug, description, price, images, is_active, created_at)
   VALUES ('p1', 'c1', 'Haircut', 'haircut', '', 2000, '[]', 1, '2026-01-01'), ('p2', 'c1', 'Colour', 'colour', '', 6000, '[]', 1, '2026-01-01')`,
);
run(
  "INSERT INTO product_variants (id, product_id, size, color, stock) VALUES ('v1','p1','Standard','Standard',0), ('v2','p2','Standard','Standard',0)",
);
sqlite.exec("INSERT INTO store_appointments (id, enabled, updated_at) VALUES (1, 1, '2026-01-01')");

// Monday 28 December 2026 is the day we book; "now" is Sunday 27th, 10:00 in Karachi
const MONDAY = '2026-12-28';
const now = new Date(instantOf('2026-12-27', '10:00', 'Asia/Karachi'));
const config = await getConfig(db);
const week = [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '10:00', end: '18:00' }));

await check('the clock works in the store time zone', async () => {
  assert.equal(instantOf(MONDAY, '10:00', 'Asia/Karachi'), Date.UTC(2026, 11, 28, 5, 0));
  assert.equal(localNow('Asia/Karachi', now).day, '2026-12-27');
  assert.equal(localNow('Asia/Karachi', new Date(Date.UTC(2026, 11, 27, 20, 0))).day, '2026-12-28');
});

let sana;
let mina;
await check(
  'a product becomes a service; people are added with hours and their own price',
  async () => {
    await providers.saveService(db, 'p1', { bookable: true, duration: 60 });
    await providers.saveService(db, 'p2', { bookable: true, duration: 120 });
    const stock = sqlite.prepare("SELECT stock FROM product_variants WHERE id = 'v1'").get().stock;
    assert.ok(stock > 1000, 'a service has no stock to run out');
    sana = await providers.saveProvider(db, null, {
      name: 'Sana',
      title: 'Senior stylist',
      bio: 'Twelve years of cuts.',
      specialities: ['Bridal', 'Colour'],
      years: 12,
      hours: week,
      services: [{ productId: 'p1', price: 3000 }, { productId: 'p2' }],
    });
    mina = await providers.saveProvider(db, null, {
      name: 'Mina',
      hours: week,
      services: [{ productId: 'p1' }],
    });
    const shop = await providers.shopProviders(db, 'p1');
    assert.deepEqual(
      shop.providers.map((item) => [item.name, item.price]),
      [
        ['Sana', 3000],
        ['Mina', 2000],
      ],
    );
    assert.equal(shop.providers[0].years, 12);
    assert.equal(
      (await providers.shopServices(db)).find((item) => item.id === 'p1').fromPrice,
      2000,
    );
  },
);

await check('free times follow working hours, the step and the notice', async () => {
  const [day] = await freeTimes(db, config, {
    providerId: sana.id,
    minutes: 60,
    from: MONDAY,
    to: MONDAY,
    now,
  });
  assert.equal(day.slots[0].start, '10:00');
  assert.equal(day.slots.at(-1).start, '17:00'); // a 60 minute visit must end by 18:00
  assert.equal(day.slots.length, 15); // every 30 minutes
  const sunday = await freeTimes(db, config, {
    providerId: sana.id,
    minutes: 60,
    from: '2026-12-27',
    to: '2026-12-27',
    now,
  });
  assert.equal(sunday[0].slots.length, 0); // not a working day
  const same = await freeTimes(db, config, {
    providerId: sana.id,
    minutes: 60,
    from: MONDAY,
    to: MONDAY,
    now: new Date(instantOf(MONDAY, '09:00', 'Asia/Karachi')),
  });
  assert.equal(same[0].slots[0].start, '11:00'); // two hours of notice
});

const customer = { name: 'Ayesha Khan', email: 'ayesha@example.com', phone: '0300 1234567' };
const request = (start, extra = {}) => ({
  productId: 'p1',
  providerId: sana.id,
  day: MONDAY,
  start,
  paymentMethod: 'cod',
  customer,
  ...extra,
});
let first;
await check(
  'booking creates an order, holds the minutes, and uses the provider price',
  async () => {
    const out = await booking.book(db, config, request('11:00'), { now });
    first = out.appointment;
    assert.equal(first.price, 3000);
    assert.equal(first.end_time, '12:00');
    assert.equal(out.order.total, 3000);
    const cells = sqlite
      .prepare('SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = ?')
      .get(first.id).n;
    assert.equal(cells, 12);
    const stock = sqlite.prepare("SELECT stock FROM product_variants WHERE id = 'v1'").get().stock;
    assert.ok(stock > 1000, 'booking does not use up stock');
  },
);

await check('the same time, or an overlapping one, is refused; the next one is fine', async () => {
  await rejects(booking.book(db, config, request('11:00'), { now }), 'no longer free|just taken');
  await rejects(booking.book(db, config, request('11:30'), { now }), 'no longer free|just taken');
  await rejects(booking.book(db, config, request('10:30'), { now }), 'no longer free|just taken');
  await booking.book(db, config, request('12:00'), { now }); // back to back is allowed
  const other = await booking.book(db, config, request('11:00', { providerId: mina.id }), { now }); // another person, same time
  assert.equal(other.appointment.price, 2000);
});

await check(
  'the database itself refuses a double booking even when the checks are skipped',
  async () => {
    assert.throws(() =>
      run(
        'INSERT INTO appointment_cells (provider_id, day, cell, appointment_id) VALUES (?, ?, ?, ?)',
        [sana.id, MONDAY, 11 * 12, first.id],
      ),
    );
  },
);

await check('bad requests are refused', async () => {
  await rejects(booking.book(db, config, request('11:07'), { now }), 'day and a time');
  await rejects(booking.book(db, config, request('09:00'), { now }), 'no longer free');
  await rejects(
    booking.book(db, config, request('11:00', { paymentMethod: 'cash' }), { now }),
    'how you will pay',
  );
  await rejects(
    booking.book(db, config, request('14:00', { day: '2027-03-01' }), { now }),
    'days ahead',
  );
  await rejects(
    booking.book(db, config, request('14:00', { day: '2026-12-20' }), { now }),
    'passed',
  );
  await rejects(
    booking.book(db, config, request('14:00', { productId: 'p2', providerId: mina.id }), { now }),
    'not offered',
  );
  await rejects(
    booking.book(db, config, request('14:00', { customer: { ...customer, email: 'nope' } }), {
      now,
    }),
    'email',
  );
});

let row = await booking.findById(db, first.id);
await check('a booking is a normal order and says what can still be done', async () => {
  const shaped = booking.shape(row, config, now);
  assert.equal(shaped.status, 'booked');
  assert.equal(shaped.canCancel, true);
  assert.equal(shaped.freeCancel, true);
  assert.equal(
    booking.shape(row, config, new Date(instantOf(MONDAY, '09:00', 'Asia/Karachi'))).freeCancel,
    false,
  );
  assert.equal(
    booking.shape(row, config, new Date(instantOf(MONDAY, '11:30', 'Asia/Karachi'))).canCancel,
    false,
  );
  assert.equal(
    sqlite.prepare('SELECT status FROM orders WHERE id = ?').get(row.order_id).status,
    'pending',
  );
});

await check('cancelling in time is free and gives the minutes back', async () => {
  const result = await booking.cancelByCustomer(db, config, row, 'Plans changed', now);
  assert.equal(result.fee, 0);
  row = await booking.findById(db, first.id);
  assert.equal(row.status, 'cancelled');
  assert.equal(
    sqlite.prepare('SELECT status FROM orders WHERE id = ?').get(row.order_id).status,
    'cancelled',
  );
  assert.equal(
    sqlite
      .prepare('SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = ?')
      .get(first.id).n,
    0,
  );
  await booking.book(db, config, request('11:00'), { now }); // the time is free again
  await rejects(booking.cancelByCustomer(db, config, row, '', now), 'already closed');
});

await saveConfig(db, { cancelHours: 4, lateFeePercent: 50, noShowFeePercent: 100 });
const rules = await getConfig(db);
let late;
await check(
  'cancelling late costs the late fee; cancelling after the start is refused',
  async () => {
    late = (await booking.book(db, rules, request('15:00'), { now })).appointment;
    const lateRow = await booking.findById(db, late.id);
    const at = new Date(instantOf(MONDAY, '13:00', 'Asia/Karachi')); // two hours before
    const result = await booking.cancelByCustomer(db, rules, lateRow, '', at);
    assert.equal(result.fee, 1500);
    assert.equal((await booking.findById(db, late.id)).fee, 1500);
    const next = (await booking.book(db, rules, request('15:00'), { now })).appointment;
    await rejects(
      booking.cancelByCustomer(
        db,
        rules,
        await booking.findById(db, next.id),
        '',
        new Date(instantOf(MONDAY, '15:10', 'Asia/Karachi')),
      ),
      'started',
    );
  },
);

await check('the store marks who came, who did not, and can undo it', async () => {
  const mark = (await booking.book(db, rules, request('16:30'), { now })).appointment;
  let current = await booking.findById(db, mark.id);
  await booking.mark(db, rules, current, 'completed');
  current = await booking.findById(db, mark.id);
  assert.equal(current.status, 'completed');
  assert.equal(
    sqlite.prepare('SELECT status FROM orders WHERE id = ?').get(current.order_id).status,
    'delivered',
  );
  await booking.mark(db, rules, current, 'no_show');
  current = await booking.findById(db, mark.id);
  assert.equal(current.fee, 3000); // 100% of the price
  assert.equal(
    sqlite.prepare('SELECT status FROM orders WHERE id = ?').get(current.order_id).status,
    'cancelled',
  );
  await booking.mark(db, rules, current, 'booked');
  current = await booking.findById(db, mark.id);
  assert.equal(current.status, 'booked');
  assert.equal(current.fee, 0);
  await rejects(
    booking.mark(db, rules, await booking.findById(db, late.id), 'completed'),
    'cancelled',
  );
});

await check('moving a booking releases the old time and takes the new one together', async () => {
  const WED = '2026-12-30';
  await booking.book(db, rules, request('12:00', { day: WED }), { now }); // someone else
  const mover = (await booking.book(db, rules, request('10:00', { day: WED }), { now }))
    .appointment;
  const current = await booking.findById(db, mover.id);
  await rejects(
    booking.reschedule(db, rules, current, { day: WED, start: '12:00' }, { now }),
    'no longer free',
  ); // taken
  await booking.reschedule(db, rules, current, { day: WED, start: '10:30' }, { now }); // overlaps its own old time: allowed
  const moved = await booking.findById(db, mover.id);
  assert.equal(moved.start_time, '10:30');
  assert.equal(moved.end_time, '11:30');
  assert.equal(
    sqlite
      .prepare('SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = ?')
      .get(mover.id).n,
    12,
  );
  const close = new Date(instantOf(WED, '09:00', 'Asia/Karachi'));
  await rejects(
    booking.reschedule(db, rules, moved, { day: WED, start: '14:00' }, { now: close }),
    'up to 4 hours',
  );
  await booking.reschedule(
    db,
    rules,
    moved,
    { day: WED, start: '14:00' },
    { now: close, store: true },
  );
  assert.equal((await booking.findById(db, mover.id)).start_time, '14:00');
  assert.equal(
    sqlite
      .prepare('SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = ?')
      .get(mover.id).n,
    12,
  );
});

await check('time off removes times, and the day view shows everything', async () => {
  await providers.addOff(db, mina.id, { from: '2026-12-29', reason: 'Wedding' });
  const [tuesday] = await freeTimes(db, rules, {
    providerId: mina.id,
    minutes: 60,
    from: '2026-12-29',
    to: '2026-12-29',
    now,
  });
  assert.equal(tuesday.slots.length, 0);
  const view = await admin.dayView(db, rules, MONDAY, now);
  const lane = view.providers.find((item) => item.name === 'Sana');
  assert.ok(lane.appointments.length >= 4);
  assert.ok(lane.free.length >= 1);
  assert.equal(view.counts.booked >= 4, true);
  const off = await admin.dayView(db, rules, '2026-12-29', now);
  assert.equal(off.providers.find((item) => item.name === 'Mina').off.length, 1);
});

await check('the list filters and a customer has a history', async () => {
  const noShows = await admin.list(db, rules, { status: 'no_show' }, now);
  assert.equal(noShows.length, 0); // the earlier no-show was undone
  assert.ok((await admin.list(db, rules, { q: 'ayesha' }, now)).length >= 4);
  assert.equal((await admin.list(db, rules, { q: 'nobody' }, now)).length, 0);
  const one = await admin.detail(db, rules, first.id, now);
  assert.equal(one.history.cancelled >= 1, true);
});

await check('a person with bookings is switched off, not deleted', async () => {
  assert.deepEqual(await providers.removeProvider(db, sana.id), { removed: false, hidden: true });
  assert.equal((await providers.shopProviders(db, 'p1')).providers.length, 1);
  const spare = await providers.saveProvider(db, null, { name: 'Spare', hours: [], services: [] });
  assert.deepEqual(await providers.removeProvider(db, spare.id), { removed: true, hidden: false });
});

await check('reminders go out once, only for bookings inside the window', async () => {
  await saveConfig(db, { remindEmail: true, remindHours: 24 });
  const tomorrow = new Date(instantOf(MONDAY, '08:00', 'Asia/Karachi')); // within 24 h of the 11:00 and later bookings
  const sent = await sendDue(db, {}, { waitUntil() {} }, tomorrow);
  assert.ok(sent >= 1);
  assert.equal(await sendDue(db, {}, { waitUntil() {} }, tomorrow), 0);
});

console.log(`appointments: ${count} checks passed`);
