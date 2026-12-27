// Reminders: run every few minutes by the Worker's schedule. Each appointment gets one, when it is inside the reminder window.
import { queueEmail } from '../email/index.js';
import { queueWhatsApp } from '../whatsapp/index.js';
import { getConfig } from './config.js';
import { cancelByStore, shape } from './booking.js';
import { addDays, instantOf, localNow } from './time.js';

// The parts of a request that the email and WhatsApp senders use, for jobs that have no request.
export const jobContext = (db, env, executionCtx) => ({
  get: (key) => (key === 'db' ? db : undefined),
  env,
  executionCtx,
  req: { url: env.PUBLIC_URL || 'https://localhost/' },
});

export async function sendDue(db, env, executionCtx, now = new Date()) {
  const config = await getConfig(db).catch(() => null);
  if (!config?.enabled || (!config.remindEmail && !config.remindWhatsapp)) return 0;
  const today = localNow(config.timezone, now).day;
  const rows = await db
    .all(
      `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id, o.id AS order_row_id
       FROM appointments a JOIN orders o ON o.id = a.order_id
       WHERE a.status = 'booked' AND a.reminder_sent_at IS NULL AND a.day >= ? AND a.day <= ?`,
      [today, addDays(today, Math.ceil(config.remindHours / 24) + 1)],
    )
    .catch(() => []);
  let sent = 0;
  for (const row of rows) {
    const start = instantOf(row.day, row.start_time, config.timezone);
    if (start <= now.getTime() || start - now.getTime() > config.remindHours * 3_600_000) continue;
    // claim it first, so two overlapping runs never send twice
    const claim = await db.run(
      'UPDATE appointments SET reminder_sent_at = ? WHERE id = ? AND reminder_sent_at IS NULL',
      [now.toISOString(), row.id],
    );
    if (!claim.changes) continue;
    const order = {
      id: row.order_id,
      order_number: row.order_number,
      customer_name: row.customer_name,
      email: row.email,
      phone: row.phone,
      user_id: row.user_id,
      payment_method: row.payment_method,
      total: row.total,
    };
    const data = { order, appointment: shape(row, config, now), place: config.placeNote };
    const context = jobContext(db, env, executionCtx);
    if (config.remindEmail && row.email) queueEmail(context, 'appointment_reminder', data);
    if (config.remindWhatsapp) queueWhatsApp(context, 'appointment_reminder', data);
    sent += 1;
  }
  return sent;
}

// A booking that is to be paid online holds its time only while the payment can still be made: after 30 minutes without a payment the
// time is released, so a customer who closed the page does not block the provider.
export async function releaseUnpaid(db, now = new Date()) {
  const config = await getConfig(db).catch(() => null);
  if (!config?.enabled) return 0;
  const before = new Date(now.getTime() - 30 * 60_000).toISOString();
  const rows = await db
    .all(
      `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id
       FROM appointments a JOIN orders o ON o.id = a.order_id
       WHERE a.status = 'booked' AND o.payment_method = 'jazzcash' AND a.created_at < ?
         AND NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id = a.order_id)`,
      [before],
    )
    .catch(() => []);
  for (const row of rows)
    await cancelByStore(db, config, row, 'The online payment was not completed');
  return rows.length;
}
