// Track an order by number and phone, request a return, and link guest orders to an account.
import { HttpError, notFound } from '../../lib/http.js';
import * as orders from '../../repos/orderRepo.js';
import * as settingsRepo from '../../repos/settingsRepo.js';
import * as returns from './returns.js';

// "Where is my order?" for people without an account: the order number AND the phone used at checkout must both match.
// Wrong guesses are counted per network address, so order numbers cannot be tried one after another.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 15;
const NOT_FOUND =
  'We could not find an order with that number and phone. Check them and try again.';

const digits = (text) => String(text || '').replace(/\D/g, '');
// +92 300 1234567, 0300-1234567 and 3001234567 are the same phone: compare the last 10 digits
export const samePhone = (phone, currentPhone) => {
  const currentDigits = digits(phone);
  const statements = digits(currentPhone);
  return (
    currentDigits.length >= 7 &&
    statements.length >= 7 &&
    currentDigits.slice(-10) === statements.slice(-10)
  );
};

async function guard(db, ip) {
  if (!ip) return;
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const number = Number(
    (
      await db.first('SELECT COUNT(*) AS n FROM track_attempts WHERE ip = ? AND at >= ?', [
        ip,
        since,
      ])
    )?.n || 0,
  );
  if (number >= MAX_FAILS)
    throw new HttpError(429, 'Too many tries. Please wait a few minutes and try again.');
}
async function failed(db, ip) {
  if (!ip) return;
  const now = new Date().toISOString();
  await db.batch([
    ['INSERT INTO track_attempts (ip, at) VALUES (?, ?)', [ip, now]],
    [
      'DELETE FROM track_attempts WHERE at < ?',
      [new Date(Date.now() - 24 * 3600 * 1000).toISOString()],
    ],
  ]);
}

// The order, only if number and phone both match.
export async function find(db, { number, phone } = {}, ip = '') {
  await guard(db, ip);
  const no = String(number || '')
    .trim()
    .toUpperCase()
    .slice(0, 40);
  const row =
    no && phone
      ? await db.first('SELECT id, phone FROM orders WHERE UPPER(order_number) = ?', [no])
      : null;
  if (!row || !samePhone(row.phone, phone)) {
    await failed(db, ip);
    throw notFound(NOT_FOUND);
  }
  return orders.findById(db, row.id);
}

// What the page may show: no network address, and never the cost price (items never carry it).
export async function publicOrder(db, order) {
  const { ip, ...object } = order;
  object.return_info = returns.eligibility(object, await settingsRepo.getAll(db));
  return object;
}

export async function track(db, body, ip) {
  const order = await find(db, body, ip);
  return { order: await publicOrder(db, order), reasons: returns.RETURN_REASONS };
}

export async function requestReturn(db, body, ip) {
  const order = await find(db, body, ip);
  const currentReturn = await returns.createReturn(db, order, body);
  return {
    ...currentReturn,
    ret: currentReturn.order.returns.find((item) => item.id === currentReturn.returnId),
  };
}

// A signed-in customer adds a guest order to their account (same proof as tracking).
export async function claim(db, userId, body, ip) {
  const order = await find(db, body, ip);
  if (order.user_id && order.user_id !== userId) throw notFound(NOT_FOUND); // another account owns it: never confirm it exists
  if (!order.user_id)
    await db.run('UPDATE orders SET user_id = ? WHERE id = ? AND user_id IS NULL', [
      userId,
      order.id,
    ]);
  return { ...order, user_id: userId };
}

// At sign-up: earlier guest orders that carry BOTH the same email and the same phone join the new account.
// (An email alone is not proof: nobody has confirmed it belongs to the person signing up. Other orders can be added by number.)
export async function linkGuestOrders(db, user) {
  if (!user?.phone || !user?.email) return 0;
  const rows = await db.all(
    'SELECT id, phone FROM orders WHERE user_id IS NULL AND LOWER(email) = ?',
    [String(user.email).toLowerCase()],
  );
  const mine = rows.filter((row) => samePhone(row.phone, user.phone));
  for (const item of mine)
    await db.run('UPDATE orders SET user_id = ? WHERE id = ? AND user_id IS NULL', [
      user.id,
      item.id,
    ]);
  return mine.length;
}
