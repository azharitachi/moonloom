// Time slots: the store's weekly delivery/pickup windows, which ones a shopper can still book, and booking one with an order.
import { nowIso } from '../../lib/ids.js';
import { badRequest, conflict, HttpError } from '../../lib/http.js';
import { failIf } from '../../db/guard.js';

const DEFAULTS = {
  enabled: false,
  required: true,
  lead_minutes: 120,
  days_ahead: 7,
  timezone: 'Asia/Karachi',
  windows: [],
  closed: [],
};
const MAX_WINDOWS_PER_DAY = 12;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const parseList = (text) => {
  try {
    const list = JSON.parse(text || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

export async function getConfig(db) {
  const row = await db.first('SELECT * FROM store_slots WHERE id = 1').catch(() => null); // table missing = the store has not been updated yet
  if (!row) return { ...DEFAULTS };
  return {
    enabled: !!Number(row.enabled),
    required: !!Number(row.required),
    lead_minutes: Number(row.lead_minutes),
    days_ahead: Number(row.days_ahead),
    timezone: row.timezone || DEFAULTS.timezone,
    windows: parseList(row.windows),
    closed: parseList(row.closed),
  };
}

const whole = (value, name, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw badRequest(`${name} must be a whole number from ${min} to ${max}`);
  return number;
};

function cleanWindows(list) {
  if (!Array.isArray(list)) throw badRequest('Slots must be a list');
  const out = list.map((item) => {
    const day = whole(item?.day, 'Day', 0, 6);
    if (!TIME.test(String(item?.start)) || !TIME.test(String(item?.end)))
      throw badRequest('Each slot needs a start and an end time');
    if (minutesOf(item.start) >= minutesOf(item.end))
      throw badRequest('A slot must end after it starts');
    return {
      day,
      start: item.start,
      end: item.end,
      capacity: whole(item.capacity ?? 0, 'Orders per slot', 0, 1000),
    };
  });
  out.sort((left, right) => left.day - right.day || minutesOf(left.start) - minutesOf(right.start));
  for (let index = 1; index < out.length; index += 1) {
    const before = out[index - 1];
    if (before.day === out[index].day && minutesOf(out[index].start) < minutesOf(before.end))
      throw badRequest(
        `Two slots overlap (${before.start}–${before.end} and ${out[index].start}–${out[index].end})`,
      );
  }
  for (let day = 0; day < 7; day += 1)
    if (out.filter((item) => item.day === day).length > MAX_WINDOWS_PER_DAY)
      throw badRequest(`At most ${MAX_WINDOWS_PER_DAY} slots a day`);
  return out;
}

// Whether shoppers are offered slots: the service provider has switched the feature on and there is at least one slot to pick.
export const isLive = (cfg) => cfg.enabled && cfg.windows.length > 0;

// The feature is switched on or off by the service provider (the Console), never from here: saving keeps that switch as it is.
export async function requireEnabled(db) {
  const cfg = await getConfig(db);
  if (!cfg.enabled)
    throw new HttpError(404, 'Time slots are not part of your plan.', { code: 'not_enabled' });
  return cfg;
}

export async function saveConfig(db, body = {}) {
  const { enabled } = await requireEnabled(db);
  const timezone = String(body.timezone || DEFAULTS.timezone);
  try {
    localNow(timezone);
  } catch {
    throw badRequest('Unknown time zone');
  }
  const closed = [...new Set(Array.isArray(body.closed) ? body.closed.map(String) : [])]
    .filter((day) => DAY.test(day))
    .sort()
    .slice(0, 400);
  const windows = cleanWindows(body.windows);
  const object = {
    enabled: enabled ? 1 : 0,
    required: body.required === false ? 0 : 1,
    lead_minutes: whole(body.lead_minutes, 'Notice needed', 0, 60 * 24 * 30),
    days_ahead: whole(body.days_ahead, 'Days shown', 1, 60),
    timezone,
    windows: JSON.stringify(windows),
    closed: JSON.stringify(closed),
  };
  await db.run(
    `INSERT INTO store_slots (id, enabled, required, lead_minutes, days_ahead, timezone, windows, closed, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, required = excluded.required, lead_minutes = excluded.lead_minutes,
       days_ahead = excluded.days_ahead, timezone = excluded.timezone, windows = excluded.windows, closed = excluded.closed,
       updated_at = excluded.updated_at`,
    [
      object.enabled,
      object.required,
      object.lead_minutes,
      object.days_ahead,
      object.timezone,
      object.windows,
      object.closed,
      nowIso(),
    ],
  );
  return getConfig(db);
}

// ---- days and times, in the store's own time zone --------------------------------------------------------------------------
// The date and the minutes since midnight where the store is, right now.
export function localNow(timezone, at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}
const dayNumber = (day) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
const addDays = (day, count) =>
  new Date((dayNumber(day) + count) * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

// How many orders hold each slot (cancelled orders free theirs).
async function bookedCounts(db, from, to) {
  const rows = await db
    .all(
      `SELECT s.day, s.starts_at, COUNT(*) AS n FROM order_slots s JOIN orders o ON o.id = s.order_id
       WHERE s.day >= ? AND s.day <= ? AND o.status <> 'cancelled' GROUP BY s.day, s.starts_at`,
      [from, to],
    )
    .catch(() => []);
  return new Map(rows.map((row) => [`${row.day} ${row.starts_at}`, Number(row.n)]));
}

// What a shopper can choose now: the next days with at least one slot that is far enough ahead.
// `left` is null when the slot has no limit.
export async function available(db, cfg, at = new Date()) {
  if (!isLive(cfg)) return [];
  const now = localNow(cfg.timezone, at);
  const last = addDays(now.day, cfg.days_ahead - 1);
  const booked = await bookedCounts(db, now.day, last);
  const days = [];
  for (let offset = 0; offset < cfg.days_ahead; offset += 1) {
    const day = addDays(now.day, offset);
    if (cfg.closed.includes(day)) continue;
    const weekday = weekdayOf(day);
    const slots = cfg.windows
      .filter((item) => item.day === weekday)
      .filter((item) => offset * 1440 + minutesOf(item.start) >= now.minutes + cfg.lead_minutes)
      .map((item) => {
        const left = item.capacity
          ? Math.max(0, item.capacity - (booked.get(`${day} ${item.start}`) || 0))
          : null;
        return {
          start: item.start,
          end: item.end,
          capacity: item.capacity,
          left,
          full: left === 0,
        };
      });
    if (slots.length) days.push({ day, weekday, slots });
  }
  return days;
}

// The public part of the rules plus the open slots, for the checkout.
export async function forShopper(db) {
  const cfg = await getConfig(db);
  if (!isLive(cfg)) return { enabled: false };
  const days = await available(db, cfg);
  return {
    enabled: true,
    required: cfg.required,
    today: localNow(cfg.timezone).day,
    days: days.map((item) => ({
      day: item.day,
      slots: item.slots.map(({ start, end, left, full }) => ({ start, end, left, full })),
    })),
  };
}

// Checks the slot a shopper chose when placing an order. Returns the slot, or null when the store does not use slots (or the shopper
// may skip it and did).
export async function choose(db, choice, at = new Date()) {
  const cfg = await getConfig(db);
  if (!isLive(cfg)) return null;
  if (!choice || !choice.day) {
    if (cfg.required) throw badRequest('Choose a delivery time');
    return null;
  }
  const days = await available(db, cfg, at);
  const slot = days
    .find((item) => item.day === String(choice.day))
    ?.slots.find((item) => item.start === String(choice.start));
  if (!slot) throw conflict('That time is no longer available. Please pick another.');
  if (slot.full) throw conflict('That time has just been taken. Please pick another.');
  return { day: String(choice.day), start: slot.start, end: slot.end, capacity: slot.capacity };
}

// Saved together with the order. The guard stops two shoppers taking the last place: the second one's whole order is rolled back.
export const guardStatements = (slot) =>
  slot?.capacity
    ? failIf(
        `(SELECT COUNT(*) FROM order_slots s JOIN orders o ON o.id = s.order_id
          WHERE s.day = ? AND s.starts_at = ? AND o.status <> 'cancelled') >= ?`,
        [slot.day, slot.start, slot.capacity],
      )
    : [];
export const rowStatement = (orderId, slot) => [
  'INSERT INTO order_slots (order_id, day, starts_at, ends_at) VALUES (?, ?, ?, ?)',
  [orderId, slot.day, slot.start, slot.end],
];

// ---- for the admin: who is booked into what ---------------------------------------------------------------------------------
// From today for `count` days: every slot of the weekly pattern with its orders (so the seller can plan packing and rounds).
export async function schedule(db, count = 7, at = new Date()) {
  const cfg = await getConfig(db);
  const today = localNow(cfg.timezone, at).day;
  const to = addDays(today, count - 1);
  const rows = await db
    .all(
      `SELECT s.day, s.starts_at, s.ends_at, o.id, o.order_number, o.customer_name, o.status, o.total, o.city
       FROM order_slots s JOIN orders o ON o.id = s.order_id
       WHERE s.day >= ? AND s.day <= ? AND o.status <> 'cancelled' ORDER BY s.day, s.starts_at, o.created_at`,
      [today, to],
    )
    .catch(() => []);
  const ordersIn = (day, start) =>
    rows
      .filter((row) => row.day === day && row.starts_at === start)
      .map(({ id, order_number, customer_name, status, total, city }) => ({
        id,
        order_number,
        customer_name,
        status,
        total,
        city,
      }));
  const days = [];
  for (let offset = 0; offset < count; offset += 1) {
    const day = addDays(today, offset);
    const closed = cfg.closed.includes(day);
    const planned = closed ? [] : cfg.windows.filter((item) => item.day === weekdayOf(day));
    // orders booked into a slot that the weekly pattern no longer has still show up
    const extra = rows
      .filter((row) => row.day === day && !planned.some((item) => item.start === row.starts_at))
      .map((row) => ({ start: row.starts_at, end: row.ends_at, capacity: 0 }));
    const slots = [...planned, ...extra]
      .sort((left, right) => left.start.localeCompare(right.start))
      .map((item) => ({
        start: item.start,
        end: item.end,
        capacity: item.capacity,
        orders: ordersIn(day, item.start),
      }));
    days.push({ day, closed, slots });
  }
  return { days };
}
