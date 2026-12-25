// Database access for accounts: sign-in lookups, creating accounts, the customer list.
import { newId, nowIso } from '../lib/ids.js';

const PUBLIC = 'id, name, email, phone, role, created_at';

export const findByEmail = (db, email) => db.first('SELECT * FROM users WHERE email = ?', [email]);

export const findById = (db, id) => db.first(`SELECT ${PUBLIC} FROM users WHERE id = ?`, [id]);

// Returns [sql, params] so it can join an order batch.
export function insertStatement({
  id = newId(),
  name,
  email,
  phone,
  passwordHash,
  role = 'customer',
}) {
  return {
    id,
    statement: [
      `INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, name, email, phone || null, passwordHash, role, nowIso()],
    ],
  };
}

export async function create(db, data) {
  const { id, statement } = insertStatement(data);
  await db.run(...statement);
  return findById(db, id);
}

const parse = (raw) => {
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
};

// Customer list with what the admin needs to scan: orders, spend, last order and whether they accept offers.
export async function listCustomers(db) {
  const rows = await db.all(
    `SELECT u.id, u.name, u.email, u.phone, u.created_at,
            CAST((SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS INTEGER) AS order_count,
            CAST((SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.user_id = u.id AND o.status NOT IN ('cancelled', 'returned')) AS INTEGER) AS spent,
            (SELECT MAX(o.created_at) FROM orders o WHERE o.user_id = u.id) AS last_order_at,
            (SELECT data FROM user_prefs p WHERE p.user_id = u.id) AS prefs_json
     FROM users u WHERE u.role = 'customer' ORDER BY u.created_at DESC LIMIT 500`,
  );
  return rows.map(({ prefs_json, ...result }) => {
    const prefs = parse(prefs_json);
    return {
      ...result,
      accepts_offers: !!prefs.notify_offers,
      contact: prefs.contact || 'whatsapp',
    };
  });
}

// Everything the admin sees on one customer's page.
export async function customerDetail(db, id) {
  const user = await findById(db, id);
  if (!user || user.role !== 'customer') return null;
  const live = "o.user_id = ? AND o.status NOT IN ('cancelled', 'returned')";
  const top = (col, extra = '') =>
    db.all(
      `SELECT ${col} AS label, CAST(SUM(oi.qty) AS INTEGER) AS qty FROM order_items oi JOIN orders o ON o.id = oi.order_id ${extra}
     WHERE ${live} AND ${col} <> 'Standard' GROUP BY ${col} ORDER BY qty DESC LIMIT 5`,
      [id],
    );
  const [stats, categories, sizes, colors, payments, coupons, orders, prefs, addresses, wishlist] =
    await Promise.all([
      db.first(
        `SELECT CAST(COUNT(*) AS INTEGER) AS orders,
        CAST(COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'returned') THEN total ELSE 0 END), 0) AS INTEGER) AS spent,
        CAST(COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS INTEGER) AS cancelled,
        CAST(COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'returned') THEN discount ELSE 0 END), 0) AS INTEGER) AS saved_with_codes,
        MIN(created_at) AS first_order_at, MAX(created_at) AS last_order_at FROM orders WHERE user_id = ?`,
        [id],
      ),
      top(
        'c.name',
        'JOIN products p ON p.id = oi.product_id JOIN categories c ON c.id = p.category_id',
      ),
      top('oi.size'),
      top('oi.color'),
      db.all(
        'SELECT payment_method AS label, CAST(COUNT(*) AS INTEGER) AS qty FROM orders WHERE user_id = ? GROUP BY payment_method ORDER BY qty DESC',
        [id],
      ),
      db.all(
        'SELECT coupon_code AS label, CAST(COUNT(*) AS INTEGER) AS qty FROM orders WHERE user_id = ? AND coupon_code IS NOT NULL GROUP BY coupon_code ORDER BY qty DESC',
        [id],
      ),
      db.all(
        'SELECT id, order_number, status, total, discount, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 20',
        [id],
      ),
      db.first('SELECT data FROM user_prefs WHERE user_id = ?', [id]),
      db.all(
        'SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC',
        [id],
      ),
      db.all(
        `SELECT p.id, p.name, p.slug, p.price, p.images FROM wishlist w JOIN products p ON p.id = w.product_id WHERE w.user_id = ? ORDER BY w.created_at DESC LIMIT 30`,
        [id],
      ),
    ]);
  return {
    user,
    stats: {
      ...stats,
      average:
        stats.orders - stats.cancelled > 0
          ? Math.round(stats.spent / (stats.orders - stats.cancelled))
          : 0,
    },
    prefs: parse(prefs?.data),
    addresses,
    orders,
    coupons,
    favourites: { categories, sizes, colors, payments },
    wishlist: wishlist.map((item) => ({
      ...item,
      image: parse(`{"i":${item.images || '[]'}}`).i?.[0] || '',
    })),
  };
}
