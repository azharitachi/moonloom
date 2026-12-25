// WhatsApp credits: one credit = one message. A ledger of top-ups, uses and refunds; the balance is its sum, and it carries over from month to month.
import { newId, nowIso } from '../../lib/ids.js';

const MINUTE = 60000;

// The first moment of the month `now` falls in, in the store's time zone (Pakistan by default: UTC+5, no daylight saving).
export function monthStart(now = new Date(), offsetMin = 300) {
  const local = new Date(now.getTime() + offsetMin * MINUTE);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - offsetMin * MINUTE;
  return new Date(start).toISOString();
}
const monthLabel = (now, offsetMin) => {
  const local = new Date(now.getTime() + offsetMin * MINUTE);
  return local.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

const sum = async (db, where = '', params = []) =>
  Number(
    (await db.first(`SELECT COALESCE(SUM(credits), 0) AS n FROM whatsapp_credits ${where}`, params))
      ?.n || 0,
  );

export const balance = (db) => sum(db);

// Where the credits stand this month. `carried` is what was left when the month began; credits are never lost at month end.
export async function summary(db, { now = new Date(), offsetMin = 300 } = {}) {
  const from = monthStart(now, offsetMin);
  const [total, carried, added, used, refunded] = await Promise.all([
    sum(db),
    sum(db, 'WHERE created_at < ?', [from]),
    sum(db, "WHERE created_at >= ? AND kind IN ('topup', 'adjust') AND credits > 0", [from]),
    sum(db, "WHERE created_at >= ? AND kind = 'use'", [from]),
    sum(db, "WHERE created_at >= ? AND kind = 'refund'", [from]),
  ]);
  const spent = -used - refunded; // refunds give back what a failed message used
  return {
    balance: total,
    month: monthLabel(now, offsetMin),
    since: from,
    carried,
    added,
    used: Math.max(0, spent),
  };
}

// The recent ledger, newest first.
export const recent = (db, limit = 30) =>
  db.all(
    'SELECT id, kind, credits, note, paid, created_at FROM whatsapp_credits ORDER BY created_at DESC, id DESC LIMIT ?',
    [limit],
  );

// Adds credits (the service provider recorded a payment from the store).
export async function topUp(db, { credits, paid = null, note = '' }) {
  const count = Math.floor(Number(credits));
  if (!Number.isFinite(count) || count < 1 || count > 1000000)
    throw new Error('Credits must be a whole number from 1 to 1,000,000');
  await db.run(
    'INSERT INTO whatsapp_credits (id, kind, credits, note, paid, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      newId(),
      'topup',
      count,
      String(note || '').slice(0, 200) || null,
      paid == null ? null : Number(paid) || null,
      nowIso(),
    ],
  );
  return balance(db);
}

// Takes one credit for a message, only if there is one. Returns true when it was taken. The check and the write are one statement,
// so two messages going out at the same moment can never spend the same last credit.
export async function spend(db, ref, note = '') {
  const result = await db.run(
    `INSERT INTO whatsapp_credits (id, kind, credits, note, ref, created_at)
     SELECT CAST(? AS TEXT), 'use', -1, CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS TEXT)
     WHERE (SELECT COALESCE(SUM(credits), 0) FROM whatsapp_credits) >= 1`,
    [newId(), note.slice(0, 200), ref, nowIso()],
  );
  return result.changes > 0;
}

// Gives the credit back (the message did not go out). Safe to call twice for the same message.
export async function refund(db, ref, note = '') {
  const already = await db.first(
    "SELECT 1 AS x FROM whatsapp_credits WHERE ref = ? AND kind = 'refund'",
    [ref],
  );
  if (already) return false;
  await db.run(
    'INSERT INTO whatsapp_credits (id, kind, credits, note, ref, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), 'refund', 1, note.slice(0, 200) || null, ref, nowIso()],
  );
  return true;
}
