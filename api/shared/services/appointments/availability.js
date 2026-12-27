// Which times can still be booked: a provider's working hours, minus time off and appointments, for one service.
import { conflict, notFound } from '../../lib/http.js';
import { addDays, cellsOf, instantOf, localNow, toMinutes, toTime, weekdayOf } from './time.js';

// What a provider charges and how long they take for one service, or null when they do not do it.
// `existing`: for a booking that was already made, a service that has since been hidden or archived can still be moved.
export async function offer(db, providerId, productId, { existing = false } = {}) {
  const row = await db.first(
    `SELECT pr.id AS provider_id, pr.name AS provider_name, pr.active, p.id AS product_id, p.name AS service_name, p.is_active,
       p.tax_rate, COALESCE(ps.price, p.price) AS price, COALESCE(ps.duration_minutes, b.duration_minutes) AS minutes
     FROM provider_services ps JOIN providers pr ON pr.id = ps.provider_id JOIN products p ON p.id = ps.product_id
     JOIN bookable_services b ON b.product_id = p.id
     WHERE ps.provider_id = ? AND ps.product_id = ?`,
    [providerId, productId],
  );
  if (!row || !Number(row.active) || (!existing && !Number(row.is_active))) return null;
  return {
    providerId: row.provider_id,
    providerName: row.provider_name,
    productId: row.product_id,
    serviceName: row.service_name,
    taxRate: row.tax_rate,
    price: Number(row.price),
    minutes: Number(row.minutes),
  };
}

// The days from `from` to `to` with the start times that are free. Pass `ignore` (an appointment id) to treat that appointment's own
// time as free, which is how changing a booking to a nearby time works.
export async function freeTimes(
  db,
  config,
  { providerId, minutes, from, to, ignore = null, lead = true, now = new Date() },
) {
  const [hours, off, held] = await Promise.all([
    db.all('SELECT weekday, start_time, end_time FROM provider_hours WHERE provider_id = ?', [
      providerId,
    ]),
    db.all(
      'SELECT day, start_time, end_time FROM provider_off WHERE provider_id = ? AND day >= ? AND day <= ?',
      [providerId, from, to],
    ),
    db.all(
      'SELECT day, cell, appointment_id FROM appointment_cells WHERE provider_id = ? AND day >= ? AND day <= ?',
      [providerId, from, to],
    ),
  ]);
  const earliest = now.getTime() + (lead ? config.leadMinutes * 60_000 : 0);
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const blocked = new Set(
      held
        .filter((item) => item.day === day && item.appointment_id !== ignore)
        .map((item) => Number(item.cell)),
    );
    for (const item of off.filter((entry) => entry.day === day))
      for (const cell of cellsOf(
        toMinutes(item.start_time),
        toMinutes(item.end_time) - toMinutes(item.start_time),
      ))
        blocked.add(cell);
    const slots = [];
    for (const shift of hours.filter((item) => Number(item.weekday) === weekdayOf(day))) {
      const end = toMinutes(shift.end_time);
      for (
        let start = toMinutes(shift.start_time);
        start + minutes <= end;
        start += config.stepMinutes
      ) {
        if (instantOf(day, toTime(start), config.timezone) < earliest) continue;
        if (cellsOf(start, minutes).some((cell) => blocked.has(cell))) continue;
        slots.push({ start: toTime(start), end: toTime(start + minutes) });
      }
    }
    slots.sort((left, right) => left.start.localeCompare(right.start));
    days.push({ day, slots });
  }
  return days;
}

// What the booking page needs: the price, the time it takes and the days with free start times.
export async function forShopper(
  db,
  config,
  { providerId, productId, days = config.daysAhead, now = new Date() },
) {
  const found = await offer(db, providerId, productId);
  if (!found) throw notFound('That cannot be booked with this person');
  const today = localNow(config.timezone, now).day;
  const last = addDays(today, Math.min(config.daysAhead, days) - 1);
  return {
    price: found.price,
    duration: found.minutes,
    days: await freeTimes(db, config, {
      providerId,
      minutes: found.minutes,
      from: today,
      to: last,
      now,
    }),
  };
}

// Checks that this exact time is free, and says so plainly when it is not.
export async function assertFree(db, config, found, day, start, options = {}) {
  const [slot] = (
    await freeTimes(db, config, {
      providerId: found.providerId,
      minutes: found.minutes,
      from: day,
      to: day,
      ...options,
    })
  )[0].slots.filter((item) => item.start === start);
  if (!slot) throw conflict('That time is no longer free. Please pick another.');
  return slot;
}
