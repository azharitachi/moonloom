// A shopper's account page: overview, profile, password, preferences, addresses, cancelling an order.
import { hashPassword, verifyPassword } from '../../../shared/lib/password.js';
import { badRequest, forbidden, notFound } from '../../../shared/lib/http.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import * as validate from '../../../shared/lib/validate.js';
import * as account from '../../../shared/repos/accountRepo.js';
import * as orders from '../../../shared/repos/orderRepo.js';
import * as users from '../../../shared/repos/userRepo.js';
import { changeStatus } from '../../../shared/services/orders/index.js';
import { linkGuestOrders } from '../../../shared/services/orders/track.js';

const { MAX_ADDRESSES } = account;
const CONTACTS = ['whatsapp', 'sms', 'email'];
const PAYMENTS = ['cod', 'bank_transfer', 'jazzcash'];
const VIEWS = ['', 'grid', 'list'];

export async function overview(db, userId) {
  const user = await users.findById(db, userId);
  if (!user) throw notFound('Account not found');
  const [prefs, addresses, stats] = await Promise.all([
    account.getPrefs(db, userId),
    account.listAddresses(db, userId),
    account.stats(db, userId),
  ]);
  return { user, prefs, addresses, stats, max_addresses: MAX_ADDRESSES };
}

export async function updateProfile(db, userId, body) {
  const name = validate.text(body.name, 'Name', { max: limits.personName });
  const phone = body.phone ? validate.phone(body.phone) : null;
  await db.run('UPDATE users SET name = ?, phone = ? WHERE id = ?', [name, phone, userId]);
  const user = await users.findById(db, userId);
  await linkGuestOrders(db, user); // a phone added later can match earlier guest orders too
  return user;
}

export async function changePassword(db, userId, body) {
  const row = await db.first('SELECT password_hash FROM users WHERE id = ?', [userId]);
  if (!row || !(await verifyPassword(String(body.current || ''), row.password_hash)))
    throw badRequest('Current password is incorrect');
  const hash = await hashPassword(validate.password(body.next));
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, userId]);
}

export async function updatePrefs(db, userId, body) {
  const pick = (val, list, data) => (list.includes(val) ? val : data);
  const prefs = {
    contact: pick(body.contact, CONTACTS, 'whatsapp'),
    notify_orders: !!body.notify_orders,
    notify_offers: !!body.notify_offers,
    payment: pick(body.payment, PAYMENTS, 'cod'),
    size: validate.text(body.size, 'Size', { max: limits.prefSize, required: false }),
    color: validate.text(body.color, 'Colour', { max: limits.prefColor, required: false }),
    default_view: pick(body.default_view, VIEWS, ''),
  };
  await account.savePrefs(db, userId, prefs);
  return prefs;
}

function parseAddress(body) {
  return {
    label: validate.text(body.label || 'Home', 'Label', { max: limits.addressLabel }),
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    phone: validate.phone(body.phone),
    address: validate.text(body.address, 'Address', { max: limits.address }),
    city: validate.text(body.city, 'City', { max: limits.city }),
    is_default: !!body.is_default,
  };
}

export async function saveAddress(db, userId, body, id) {
  if (id) {
    if (!(await account.findAddress(db, userId, id))) throw notFound('Address not found');
  } else if ((await account.countAddresses(db, userId)) >= MAX_ADDRESSES)
    throw badRequest(`You can save up to ${MAX_ADDRESSES} addresses.`);
  const data = parseAddress(body);
  if (!id && (await account.countAddresses(db, userId)) === 0) data.is_default = true;
  return account.saveAddress(db, userId, data, id);
}

export async function removeAddress(db, userId, id) {
  if (!(await account.findAddress(db, userId, id))) throw notFound('Address not found');
  await account.removeAddress(db, userId, id);
}

// Customers may cancel their own order until it ships.
export async function cancelOrder(db, userId, orderId) {
  const order = await orders.findById(db, orderId);
  if (!order || order.user_id !== userId) throw notFound('Order not found');
  if (!['pending', 'confirmed'].includes(order.status))
    throw forbidden('This order can no longer be cancelled. Please contact us.');
  return changeStatus(db, orderId, 'cancelled');
}
