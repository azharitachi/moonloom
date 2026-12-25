// Restaurant stores: a menu instead of stock. The service provider switches the store type on (Console); the store then marks each
// item available or not available, and opens or closes the kitchen for orders.
import { badRequest, notFound } from '../../lib/http.js';
import { LIMITS } from '../../lib/limits.js';

// What an available menu item's stock is. Orders still count it down, but nobody will ever sell this many between two saves.
export const MENU_STOCK = Math.min(100_000, LIMITS.stock);
export const DEFAULT_PREP_MINUTES = 30;

export async function getConfig(db) {
  const row = await db.first('SELECT * FROM store_restaurant WHERE id = 1').catch(() => null); // table missing = the store has not been updated yet
  return {
    enabled: !!Number(row?.enabled),
    open: row ? !!Number(row.open) : true,
    prepMinutes: Number(row?.prep_minutes) || DEFAULT_PREP_MINUTES,
  };
}

export async function requireEnabled(db) {
  const config = await getConfig(db);
  if (!config.enabled) throw notFound('Restaurant mode is not switched on for this store');
  return config;
}

// The kitchen's own switches: taking orders, and how long a dish takes.
export async function saveKitchen(db, body) {
  const config = await requireEnabled(db);
  const open = body.open === undefined ? config.open : body.open === true || body.open === 1;
  const minutes =
    body.prepMinutes === undefined || body.prepMinutes === ''
      ? config.prepMinutes
      : Number(body.prepMinutes);
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240)
    throw badRequest('Preparation time must be between 5 and 240 minutes');
  await db.run(
    'UPDATE store_restaurant SET open = ?, prep_minutes = ?, updated_at = ? WHERE id = 1',
    [open ? 1 : 0, minutes, new Date().toISOString()],
  );
  return getConfig(db);
}

// Orders are refused while the kitchen is closed.
export async function assertOpen(db) {
  const config = await getConfig(db);
  if (config.enabled && !config.open)
    throw badRequest('We are not taking orders right now. Please try again later.');
}

// Every menu item with whether it is available (any variant above zero).
export async function listItems(db) {
  const rows = await db.all(
    `SELECT p.id, p.name, p.price, p.is_active, p.images, c.name AS category,
            COALESCE(MAX(v.stock), 0) AS best
       FROM products p
       JOIN categories c ON c.id = p.category_id
       LEFT JOIN product_variants v ON v.product_id = p.id
      GROUP BY p.id, p.name, p.price, p.is_active, p.images, c.name
      ORDER BY c.name, p.name`,
  );
  return rows.map((row) => {
    let image = '';
    try {
      image = JSON.parse(row.images || '[]')[0] || '';
    } catch {
      /* no picture */
    }
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      price: Number(row.price),
      active: !!Number(row.is_active),
      available: Number(row.best) > 0,
      image,
    };
  });
}

// Marks one item (all its sizes) available or not. `ids` = several items; `all` = the whole menu.
export async function setAvailable(db, { ids, all, available }) {
  await requireEnabled(db);
  const stock = available ? MENU_STOCK : 0;
  const now = new Date().toISOString();
  if (all) await db.run('UPDATE product_variants SET stock = ?', [stock]);
  else {
    const list = [...new Set((ids || []).filter((id) => typeof id === 'string'))].slice(0, 500);
    if (!list.length) throw badRequest('Choose at least one item');
    await db.run(
      `UPDATE product_variants SET stock = ? WHERE product_id IN (${list.map(() => '?').join(',')})`,
      [stock, ...list],
    );
  }
  await db.run('UPDATE store_restaurant SET updated_at = ? WHERE id = 1', [now]);
}

// A product saved in restaurant mode: every size gets the fixed menu stock, or 0 when the item is marked not available.
// `available` undefined = keep what the item is now (new items start available).
export async function menuStock(db, productId, available) {
  const config = await getConfig(db);
  if (!config.enabled) return null;
  let on = available;
  if (on === undefined || on === null) {
    on = true;
    if (productId) {
      const row = await db.first(
        'SELECT COALESCE(MAX(stock), 0) AS best FROM product_variants WHERE product_id = ?',
        [productId],
      );
      if (row && Number(row.best) <= 0) on = false;
    }
  }
  return on ? MENU_STOCK : 0;
}
