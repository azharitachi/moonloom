// What the store sees: the day's calendar by provider, the list of appointments, and one appointment with the customer's history.
import { badRequest } from '../../lib/http.js';
import { findById, shape, STATUSES } from './booking.js';
import { addDays, CELL_MINUTES, isDay, localNow, toMinutes, toTime, weekdayOf } from './time.js';

const CELLS_PER_DAY = (24 * 60) / CELL_MINUTES;
const marks = (length) => Array(length).fill('?').join(',');

// Contiguous true-runs of a day's cells as { start, end } times.
function runs(open) {
  const out = [];
  let from = -1;
  for (let cell = 0; cell <= CELLS_PER_DAY; cell += 1) {
    if (cell < CELLS_PER_DAY && open[cell]) {
      if (from < 0) from = cell;
    } else if (from >= 0) {
      out.push({ start: toTime(from * CELL_MINUTES), end: toTime(cell * CELL_MINUTES) });
      from = -1;
    }
  }
  return out;
}

// The calendar of one day: for each provider the hours they work, what is booked, what is blocked, and the time still free.
export async function dayView(db, config, day, now = new Date()) {
  if (!isDay(day)) throw badRequest('Pick a day');
  const providers = await db.all(
    'SELECT id, name, title, photo, active FROM providers ORDER BY active DESC, sort_order, name',
  );
  const ids = providers.map((row) => row.id);
  const [hours, off, rows] = ids.length
    ? await Promise.all([
        db.all(
          `SELECT provider_id, start_time, end_time FROM provider_hours WHERE weekday = ? AND provider_id IN (${marks(ids.length)})`,
          [weekdayOf(day), ...ids],
        ),
        db.all(
          `SELECT id, provider_id, start_time, end_time, reason FROM provider_off WHERE day = ? AND provider_id IN (${marks(ids.length)})`,
          [day, ...ids],
        ),
        db.all(
          `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id
           FROM appointments a JOIN orders o ON o.id = a.order_id WHERE a.day = ? ORDER BY a.start_time`,
          [day],
        ),
      ])
    : [[], [], []];
  const view = providers
    .map((provider) => {
      const open = new Array(CELLS_PER_DAY).fill(false);
      const working = hours
        .filter((item) => item.provider_id === provider.id)
        .map((item) => ({ start: item.start_time, end: item.end_time }));
      for (const shift of working)
        for (let at = toMinutes(shift.start); at < toMinutes(shift.end); at += CELL_MINUTES)
          open[at / CELL_MINUTES] = true;
      const blocked = off.filter((item) => item.provider_id === provider.id);
      for (const item of blocked)
        for (let at = toMinutes(item.start_time); at < toMinutes(item.end_time); at += CELL_MINUTES)
          open[at / CELL_MINUTES] = false;
      const mine = rows.filter((item) => item.provider_id === provider.id);
      for (const item of mine.filter((entry) => entry.status !== 'cancelled'))
        for (let at = toMinutes(item.start_time); at < toMinutes(item.end_time); at += CELL_MINUTES)
          open[at / CELL_MINUTES] = false;
      return {
        id: provider.id,
        name: provider.name,
        title: provider.title || '',
        photo: provider.photo || '',
        active: !!Number(provider.active),
        working,
        off: blocked.map((item) => ({
          id: item.id,
          start: item.start_time,
          end: item.end_time,
          reason: item.reason || '',
        })),
        free: runs(open),
        appointments: mine.map((item) => ({
          ...shape(item, config, now),
          customer: { name: item.customer_name, phone: item.phone, email: item.email },
        })),
      };
    })
    .filter((provider) => provider.active || provider.appointments.length);
  const all = view.flatMap((provider) => provider.appointments);
  return {
    day,
    today: localNow(config.timezone, now).day,
    providers: view,
    counts: {
      booked: all.filter((item) => item.status === 'booked').length,
      completed: all.filter((item) => item.status === 'completed').length,
      noShow: all.filter((item) => item.status === 'no_show').length,
      cancelled: all.filter((item) => item.status === 'cancelled').length,
    },
  };
}

// The list: filter by status, a date range, a provider, or a name, phone or booking number.
export async function list(db, config, query = {}, now = new Date()) {
  const where = [];
  const params = [];
  if (query.status && STATUSES.includes(query.status)) {
    where.push('a.status = ?');
    params.push(query.status);
  }
  if (query.from && isDay(query.from)) {
    where.push('a.day >= ?');
    params.push(query.from);
  }
  if (query.to && isDay(query.to)) {
    where.push('a.day <= ?');
    params.push(query.to);
  }
  if (query.providerId) {
    where.push('a.provider_id = ?');
    params.push(String(query.providerId));
  }
  const text = String(query.q || '')
    .trim()
    .toLowerCase();
  if (text) {
    where.push(
      '(LOWER(o.customer_name) LIKE ? OR o.phone LIKE ? OR LOWER(o.order_number) LIKE ? OR LOWER(a.service_name) LIKE ?)',
    );
    const like = `%${text.replace(/[%_]/g, '')}%`;
    params.push(like, like, like, like);
  }
  const rows = await db.all(
    `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id
     FROM appointments a JOIN orders o ON o.id = a.order_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY a.day ${query.order === 'asc' ? 'ASC' : 'DESC'}, a.start_time ${query.order === 'asc' ? 'ASC' : 'DESC'} LIMIT 300`,
    params,
  );
  return rows.map((row) => ({
    ...shape(row, config, now),
    customer: { name: row.customer_name, phone: row.phone, email: row.email },
  }));
}

// One appointment, with how often this customer has come, not come and cancelled.
export async function detail(db, config, id, now = new Date()) {
  const row = await db.first(
    `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id
     FROM appointments a JOIN orders o ON o.id = a.order_id WHERE a.id = ?`,
    [id],
  );
  if (!row) return null;
  const history = await db.all(
    `SELECT a.status, COUNT(*) AS n FROM appointments a JOIN orders o ON o.id = a.order_id
     WHERE (o.phone = ? OR (o.user_id IS NOT NULL AND o.user_id = ?)) AND a.id <> ? GROUP BY a.status`,
    [row.phone, row.user_id || '', id],
  );
  const count = (status) => Number(history.find((item) => item.status === status)?.n) || 0;
  const earlier = await db.all(
    `SELECT a.day, a.start_time, a.service_name, a.provider_name, a.status FROM appointments a JOIN orders o ON o.id = a.order_id
     WHERE (o.phone = ? OR (o.user_id IS NOT NULL AND o.user_id = ?)) AND a.id <> ? ORDER BY a.day DESC, a.start_time DESC LIMIT 8`,
    [row.phone, row.user_id || '', id],
  );
  return {
    ...shape(row, config, now),
    customer: {
      name: row.customer_name,
      phone: row.phone,
      email: row.email,
      hasAccount: !!row.user_id,
    },
    history: {
      visits: count('completed'),
      noShows: count('no_show'),
      cancelled: count('cancelled'),
      upcoming: count('booked'),
      recent: earlier.map((item) => ({
        day: item.day,
        start: item.start_time,
        service: item.service_name,
        provider: item.provider_name,
        status: item.status,
      })),
    },
  };
}

// The numbers above the list: today and the next days.
export async function summary(db, config, now = new Date()) {
  const today = localNow(config.timezone, now).day;
  const rows = await db.all(
    'SELECT day, status, COUNT(*) AS n FROM appointments WHERE day >= ? AND day <= ? GROUP BY day, status',
    [today, addDays(today, 7)],
  );
  const total = (day, status) =>
    rows
      .filter((row) => (!day || row.day === day) && (!status || row.status === status))
      .reduce((sum, row) => sum + Number(row.n), 0);
  return {
    today: {
      booked: total(today, 'booked'),
      completed: total(today, 'completed'),
      noShow: total(today, 'no_show'),
    },
    week: total(null, 'booked'),
  };
}

export { findById };
