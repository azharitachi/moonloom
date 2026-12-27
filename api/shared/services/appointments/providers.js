// Services (products that can be booked) and providers (the people or places that are booked), with their hours and time off.
import { newId, nowIso } from '../../lib/ids.js';
import { badRequest, notFound } from '../../lib/http.js';
import { LIMITS } from '../../lib/limits.js';
import { MENU_STOCK } from '../restaurant/index.js';
import { isDay, TIME, toMinutes, addDays, daysBetween } from './time.js';

// Times are on 5-minute marks, because an appointment holds the day in 5-minute cells.
const onMark = (time) => toMinutes(time) % 5 === 0;

const MAX_DURATION = 12 * 60;
const list = (text) => {
  try {
    const items = JSON.parse(text || '[]');
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
};
const firstImage = (images) => list(images)[0] || '';
const marks = (length) => Array(length).fill('?').join(',');

const whole = (value, name, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw badRequest(`${name} must be a whole number from ${min} to ${max}`);
  return number;
};
// A duration is whole 5-minute steps, because that is the size of a cell of the day.
export const duration = (value, name = 'Time') => {
  const number = whole(value, name, 5, MAX_DURATION);
  if (number % 5) throw badRequest(`${name} must be a multiple of 5 minutes`);
  return number;
};

// ---- services ----------------------------------------------------------------------------------------------------------------
// For the admin: every product, with whether it can be booked and how long it takes.
export async function adminServices(db) {
  const rows = await db.all(
    `SELECT p.id, p.name, p.price, p.images, p.is_active, c.name AS category, b.duration_minutes,
       (SELECT COUNT(*) FROM provider_services ps WHERE ps.product_id = p.id) AS providers
     FROM products p LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN bookable_services b ON b.product_id = p.id
     WHERE p.archived_at IS NULL ORDER BY c.name, p.name`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category || 'Other',
    price: Number(row.price),
    image: firstImage(row.images),
    active: !!Number(row.is_active),
    bookable: row.duration_minutes !== null && row.duration_minutes !== undefined,
    duration: row.duration_minutes === null ? 30 : Number(row.duration_minutes),
    providers: Number(row.providers) || 0,
  }));
}

// Marks a product as bookable (or not) and sets how long it takes. A bookable service has no stock to run out: it is kept at a high number.
export async function saveService(db, productId, body = {}) {
  const product = await db.first('SELECT id FROM products WHERE id = ?', [productId]);
  if (!product) throw notFound('Product not found');
  const bookable = body.bookable === true;
  if (!bookable) {
    await db.run('DELETE FROM bookable_services WHERE product_id = ?', [productId]);
    await db.run('DELETE FROM provider_services WHERE product_id = ?', [productId]);
    return;
  }
  const minutes = duration(body.duration ?? 30, 'How long it takes');
  const statements = [
    [
      `INSERT INTO bookable_services (product_id, duration_minutes, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (product_id) DO UPDATE SET duration_minutes = excluded.duration_minutes, updated_at = excluded.updated_at`,
      [productId, minutes, nowIso()],
    ],
    [
      'UPDATE product_variants SET stock = ? WHERE product_id = ? AND stock < ?',
      [MENU_STOCK, productId, MENU_STOCK],
    ],
  ];
  await db.batch(statements);
}

// ---- providers ---------------------------------------------------------------------------------------------------------------
const publicShape = (row) => ({
  id: row.id,
  name: row.name,
  title: row.title || '',
  bio: row.bio || '',
  photo: row.photo || '',
  specialities: list(row.specialities),
  years: row.years === null || row.years === undefined ? null : Number(row.years),
  languages: row.languages || '',
});

async function attach(db, rows, { today = null } = {}) {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [hours, services, off] = await Promise.all([
    db.all(
      `SELECT provider_id, weekday, start_time, end_time FROM provider_hours WHERE provider_id IN (${marks(ids.length)}) ORDER BY weekday, start_time`,
      ids,
    ),
    db.all(
      `SELECT provider_id, product_id, price, duration_minutes FROM provider_services WHERE provider_id IN (${marks(ids.length)})`,
      ids,
    ),
    today
      ? db.all(
          `SELECT id, provider_id, day, start_time, end_time, reason FROM provider_off WHERE provider_id IN (${marks(ids.length)}) AND day >= ? ORDER BY day, start_time`,
          [...ids, today],
        )
      : Promise.resolve([]),
  ]);
  return rows.map((row) => ({
    ...publicShape(row),
    active: !!Number(row.active),
    sortOrder: Number(row.sort_order) || 0,
    hours: hours
      .filter((item) => item.provider_id === row.id)
      .map((item) => ({
        weekday: Number(item.weekday),
        start: item.start_time,
        end: item.end_time,
      })),
    services: services
      .filter((item) => item.provider_id === row.id)
      .map((item) => ({
        productId: item.product_id,
        price: item.price === null ? null : Number(item.price),
        duration: item.duration_minutes === null ? null : Number(item.duration_minutes),
      })),
    off: off
      .filter((item) => item.provider_id === row.id)
      .map((item) => ({
        id: item.id,
        day: item.day,
        start: item.start_time,
        end: item.end_time,
        reason: item.reason || '',
      })),
  }));
}

export async function adminProviders(db, today) {
  const rows = await db.all('SELECT * FROM providers ORDER BY active DESC, sort_order, name');
  return attach(db, rows, { today });
}

export async function getProvider(db, id) {
  const row = await db.first('SELECT * FROM providers WHERE id = ?', [id]);
  const since = addDays(new Date().toISOString().slice(0, 10), -1); // time off from yesterday on, so today's is never missed
  return row ? (await attach(db, [row], { today: since }))[0] : null;
}

function cleanHours(list) {
  if (!Array.isArray(list)) throw badRequest('Working hours must be a list');
  const out = list.map((item) => {
    const weekday = whole(item?.weekday, 'Day', 0, 6);
    const start = String(item?.start);
    const end = String(item?.end);
    if (!TIME.test(start) || !TIME.test(end) || !onMark(start) || !onMark(end))
      throw badRequest('Each working time needs a start and an end, on a 5-minute mark');
    if (toMinutes(start) >= toMinutes(end))
      throw badRequest('Working hours must end after they start');
    return { weekday, start, end };
  });
  out.sort(
    (left, right) => left.weekday - right.weekday || toMinutes(left.start) - toMinutes(right.start),
  );
  for (let index = 1; index < out.length; index += 1)
    if (
      out[index - 1].weekday === out[index].weekday &&
      toMinutes(out[index].start) < toMinutes(out[index - 1].end)
    )
      throw badRequest('Two working times on one day overlap');
  if (out.length > 7 * 4) throw badRequest('That is too many working times');
  return out;
}

function cleanServices(list, known) {
  if (!Array.isArray(list)) throw badRequest('Services must be a list');
  const seen = new Set();
  return list.map((item) => {
    const productId = String(item?.productId || '');
    if (!known.has(productId))
      throw badRequest('One of the services cannot be booked. Mark it bookable first.');
    if (seen.has(productId)) throw badRequest('A service is listed twice');
    seen.add(productId);
    const price =
      item.price === null || item.price === undefined || item.price === ''
        ? null
        : whole(item.price, 'Price', 0, LIMITS.price);
    const minutes =
      item.duration === null || item.duration === undefined || item.duration === ''
        ? null
        : duration(item.duration, 'Time');
    return { productId, price, duration: minutes };
  });
}

// Creates or updates a provider with their hours and services in one save. Time off has its own calls.
export async function saveProvider(db, id, body = {}) {
  const existing = id ? await db.first('SELECT * FROM providers WHERE id = ?', [id]) : null;
  if (id && !existing) throw notFound('Not found');
  const name = String(body.name ?? existing?.name ?? '').trim();
  if (!name) throw badRequest('A name is required');
  if (name.length > LIMITS.personName)
    throw badRequest(`The name can be at most ${LIMITS.personName} letters`);
  const specialities = (
    Array.isArray(body.specialities) ? body.specialities : list(existing?.specialities)
  )
    .map((item) => String(item).trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 8);
  const years =
    body.years === undefined
      ? (existing?.years ?? null)
      : body.years === null || body.years === ''
        ? null
        : whole(body.years, 'Years of experience', 0, 70);
  const text = (key, max) =>
    String(body[key] === undefined ? (existing?.[key] ?? '') : body[key])
      .trim()
      .slice(0, max);
  const known = new Set(
    (await db.all('SELECT product_id FROM bookable_services')).map((row) => row.product_id),
  );
  const hours = body.hours === undefined ? null : cleanHours(body.hours);
  const services = body.services === undefined ? null : cleanServices(body.services, known);
  const providerId = id || newId();
  const statements = [];
  if (existing)
    statements.push([
      'UPDATE providers SET name = ?, title = ?, bio = ?, photo = ?, specialities = ?, years = ?, languages = ?, active = ?, sort_order = ? WHERE id = ?',
      [
        name,
        text('title', 80) || null,
        text('bio', 1200) || null,
        text('photo', 500) || null,
        JSON.stringify(specialities),
        years,
        text('languages', 80) || null,
        body.active === undefined ? Number(existing.active) : body.active ? 1 : 0,
        body.sortOrder === undefined
          ? Number(existing.sort_order) || 0
          : whole(body.sortOrder, 'Order', 0, 10000),
        providerId,
      ],
    ]);
  else {
    const count = await db.first('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM providers');
    statements.push([
      `INSERT INTO providers (id, name, title, bio, photo, specialities, years, languages, active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        providerId,
        name,
        text('title', 80) || null,
        text('bio', 1200) || null,
        text('photo', 500) || null,
        JSON.stringify(specialities),
        years,
        text('languages', 80) || null,
        body.active === false ? 0 : 1,
        Number(count?.n) || 0,
        nowIso(),
      ],
    ]);
  }
  if (hours) {
    statements.push(['DELETE FROM provider_hours WHERE provider_id = ?', [providerId]]);
    for (const item of hours)
      statements.push([
        'INSERT INTO provider_hours (provider_id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)',
        [providerId, item.weekday, item.start, item.end],
      ]);
  }
  if (services) {
    statements.push(['DELETE FROM provider_services WHERE provider_id = ?', [providerId]]);
    for (const item of services)
      statements.push([
        'INSERT INTO provider_services (provider_id, product_id, price, duration_minutes) VALUES (?, ?, ?, ?)',
        [providerId, item.productId, item.price, item.duration],
      ]);
  }
  await db.batch(statements);
  return getProvider(db, providerId);
}

// A provider with no appointments can be removed. One with a history is switched off instead, so the history keeps its name.
export async function removeProvider(db, id) {
  const row = await db.first('SELECT id FROM providers WHERE id = ?', [id]);
  if (!row) throw notFound('Not found');
  const used = await db.first('SELECT 1 AS x FROM appointments WHERE provider_id = ?', [id]);
  if (used) {
    await db.run('UPDATE providers SET active = 0 WHERE id = ?', [id]);
    return { removed: false, hidden: true };
  }
  await db.batch([
    ['DELETE FROM provider_hours WHERE provider_id = ?', [id]],
    ['DELETE FROM provider_off WHERE provider_id = ?', [id]],
    ['DELETE FROM provider_services WHERE provider_id = ?', [id]],
    ['DELETE FROM providers WHERE id = ?', [id]],
  ]);
  return { removed: true, hidden: false };
}

// ---- time off ----------------------------------------------------------------------------------------------------------------
// Blocks time from `from` to `to` (days, inclusive). Without times the whole day is blocked.
export async function addOff(db, providerId, body = {}) {
  if (!(await db.first('SELECT id FROM providers WHERE id = ?', [providerId])))
    throw notFound('Not found');
  const from = String(body.from || body.day || '');
  const to = String(body.to || from);
  if (!isDay(from) || !isDay(to)) throw badRequest('Pick the day or days');
  if (to < from) throw badRequest('The last day cannot be before the first day');
  if (daysBetween(from, to) > 60) throw badRequest('Block at most 60 days at once');
  const start = body.start ? String(body.start) : '00:00';
  const end = body.end ? String(body.end) : '24:00';
  if (
    !TIME.test(start) ||
    !TIME.test(end) ||
    !onMark(start) ||
    !onMark(end) ||
    toMinutes(start) >= toMinutes(end)
  )
    throw badRequest('The end time must be after the start time, on a 5-minute mark');
  const reason = String(body.reason || '')
    .trim()
    .slice(0, 100);
  const statements = [];
  for (let day = from; day <= to; day = addDays(day, 1))
    statements.push([
      'INSERT INTO provider_off (id, provider_id, day, start_time, end_time, reason) VALUES (?, ?, ?, ?, ?, ?)',
      [newId(), providerId, day, start, end, reason || null],
    ]);
  await db.batch(statements);
  return statements.length;
}

export const removeOff = (db, providerId, offId) =>
  db.run('DELETE FROM provider_off WHERE id = ? AND provider_id = ?', [offId, providerId]);

// ---- what shoppers see ---------------------------------------------------------------------------------------------------------
// Services that can be booked right now: active, and at least one active provider does them.
export async function shopServices(db) {
  const rows = await db.all(
    `SELECT p.id, p.slug, p.name, p.description, p.price, p.images, c.name AS category, b.duration_minutes,
       (SELECT MIN(COALESCE(ps.price, p.price)) FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id
          WHERE ps.product_id = p.id AND pr.active = 1) AS from_price,
       (SELECT MAX(COALESCE(ps.price, p.price)) FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id
          WHERE ps.product_id = p.id AND pr.active = 1) AS to_price,
       (SELECT COUNT(*) FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id
          WHERE ps.product_id = p.id AND pr.active = 1) AS providers
     FROM bookable_services b JOIN products p ON p.id = b.product_id LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.is_active = 1 ORDER BY c.name, p.name`,
  );
  return rows
    .filter((row) => Number(row.providers) > 0)
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      description: row.description || '',
      category: row.category || 'Other',
      image: firstImage(row.images),
      duration: Number(row.duration_minutes),
      fromPrice: Number(row.from_price),
      toPrice: Number(row.to_price),
      providers: Number(row.providers),
    }));
}

// The providers who do one service, with what each charges and how long each takes.
export async function shopProviders(db, productId) {
  const service = await db.first(
    `SELECT p.id, p.name, p.price, b.duration_minutes FROM bookable_services b JOIN products p ON p.id = b.product_id
     WHERE p.id = ? AND p.is_active = 1`,
    [productId],
  );
  if (!service) throw notFound('That service cannot be booked');
  const rows = await db.all(
    `SELECT pr.*, ps.price AS own_price, ps.duration_minutes AS own_duration
     FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id
     WHERE ps.product_id = ? AND pr.active = 1 ORDER BY pr.sort_order, pr.name`,
    [productId],
  );
  return {
    service: { id: service.id, name: service.name, duration: Number(service.duration_minutes) },
    providers: rows.map((row) => ({
      ...publicShape(row),
      price: row.own_price === null ? Number(service.price) : Number(row.own_price),
      duration:
        row.own_duration === null ? Number(service.duration_minutes) : Number(row.own_duration),
    })),
  };
}
