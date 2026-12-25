// A shopper's saved addresses and preferences.
import { newId, nowIso } from '../lib/ids.js';

const DEFAULT_PREFS = {
  contact: 'whatsapp', // whatsapp | sms | email
  notify_orders: true,
  notify_offers: false,
  payment: 'cod',
  size: '',
  color: '',
  default_view: '', // '' = store default | grid | list
};

export async function getPrefs(db, userId) {
  const row = await db.first('SELECT data FROM user_prefs WHERE user_id = ?', [userId]);
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(row?.data || '{}') };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(db, userId, prefs) {
  const data = JSON.stringify(prefs);
  const has = await db.first('SELECT user_id FROM user_prefs WHERE user_id = ?', [userId]);
  if (has) await db.run('UPDATE user_prefs SET data = ? WHERE user_id = ?', [data, userId]);
  else await db.run('INSERT INTO user_prefs (user_id, data) VALUES (?, ?)', [userId, data]);
}

export const MAX_ADDRESSES = 5;

// [sql, params] for a batch: a new saved address.
export const addressInsertStatement = (userId, value, isDefault) => [
  'INSERT INTO user_addresses (id, user_id, label, name, phone, address, city, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  [
    newId(),
    userId,
    value.label || 'Home',
    value.name,
    value.phone,
    value.address,
    value.city,
    isDefault ? 1 : 0,
    nowIso(),
  ],
];

// Saves an address from checkout unless the customer already has it (same street + city) or is at the limit.
export async function rememberAddress(db, userId, value) {
  const have = await listAddresses(db, userId);
  const same = (item) =>
    item.address.trim().toLowerCase() === value.address.trim().toLowerCase() &&
    item.city.trim().toLowerCase() === value.city.trim().toLowerCase();
  if (have.some(same) || have.length >= MAX_ADDRESSES) return false;
  await db.run(
    ...addressInsertStatement(
      userId,
      { ...value, label: have.length ? `Address ${have.length + 1}` : 'Home' },
      have.length === 0,
    ),
  );
  return true;
}

export const listAddresses = (db, userId) =>
  db.all(
    'SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC LIMIT 20',
    [userId],
  );

export const countAddresses = async (db, userId) =>
  (
    await db.first('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM user_addresses WHERE user_id = ?', [
      userId,
    ])
  ).n;

export const findAddress = (db, userId, id) =>
  db.first('SELECT * FROM user_addresses WHERE id = ? AND user_id = ?', [id, userId]);

// Saving a default address un-defaults the others in the same batch.
export async function saveAddress(db, userId, value, id) {
  const aid = id || newId();
  const stmts = [];
  if (value.is_default)
    stmts.push(['UPDATE user_addresses SET is_default = 0 WHERE user_id = ?', [userId]]);
  if (id) {
    stmts.push([
      'UPDATE user_addresses SET label = ?, name = ?, phone = ?, address = ?, city = ?, is_default = ? WHERE id = ? AND user_id = ?',
      [
        value.label,
        value.name,
        value.phone,
        value.address,
        value.city,
        value.is_default ? 1 : 0,
        id,
        userId,
      ],
    ]);
  } else {
    stmts.push([
      'INSERT INTO user_addresses (id, user_id, label, name, phone, address, city, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        aid,
        userId,
        value.label,
        value.name,
        value.phone,
        value.address,
        value.city,
        value.is_default ? 1 : 0,
        nowIso(),
      ],
    ]);
  }
  await db.batch(stmts);
  return findAddress(db, userId, aid);
}

export const removeAddress = (db, userId, id) =>
  db.run('DELETE FROM user_addresses WHERE id = ? AND user_id = ?', [id, userId]);

export async function stats(db, userId) {
  const row = await db.first(
    `SELECT CAST(COUNT(*) AS INTEGER) AS orders,
            CAST(COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'returned') THEN total ELSE 0 END), 0) AS INTEGER) AS spent
     FROM orders WHERE user_id = ?`,
    [userId],
  );
  return row;
}

// ---- wishlist (saved items) ----
export const wishlistIds = async (db, userId) =>
  (
    await db.all('SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY created_at DESC', [
      userId,
    ])
  ).map((item) => item.product_id);

export async function addWish(db, userId, productId) {
  const has = await db.first(
    'SELECT product_id FROM wishlist WHERE user_id = ? AND product_id = ?',
    [userId, productId],
  );
  if (!has)
    await db.run('INSERT INTO wishlist (user_id, product_id, created_at) VALUES (?, ?, ?)', [
      userId,
      productId,
      nowIso(),
    ]);
}

export const removeWish = (db, userId, productId) =>
  db.run('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?', [userId, productId]);
