// Finding things to sell: search by name, or scan a barcode.
import { notFound } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { findByBarcode } from '../products/barcodes.js';
import { UPCOMING_SQL } from '../products/launch.js';
import { parseExtra } from '../../lib/options.js';

// ---- finding items -----------------------------------------------------------------------------------------------------------------
const HELD_HERE = `EXISTS (SELECT 1 FROM branch_stock hs JOIN product_variants hv ON hv.id = hs.variant_id WHERE hv.product_id = p.id AND hs.branch_id = ? AND hs.stock > 0)`;

export const ITEM_SQL = `SELECT v.id AS variant_id, p.id AS product_id, p.name, v.size, v.color, v.extra, v.sku, p.images, COALESCE(v.price, p.price) AS price,
    COALESCE(s.stock, 0) AS stock, c.name AS category, (SELECT barcode FROM variant_barcodes b WHERE b.variant_id = v.id LIMIT 1) AS barcode
  FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id
  LEFT JOIN branch_stock s ON s.variant_id = v.id AND s.branch_id = ?
  LEFT JOIN product_launch l ON l.product_id = p.id`;

// a product with no price ("contact for price") cannot be rung up at the till
export const PRICED = 'p.price_on_request = 0 AND v.price_on_request = 0';

export const mapItem = ({ images, ...variant }) => {
  let img = null;
  try {
    img = JSON.parse(images || '[]')[0] || null;
  } catch {
    /* none */
  }
  return {
    ...variant,
    extra: parseExtra(variant.extra),
    stock: Number(variant.stock),
    price: Number(variant.price),
    image: img,
  };
};

// The till lists PRODUCTS a page at a time (a product keeps all its sizes/colours together), alphabetical.
// q: name, SKU or barcode · category: a category name · page: 0, 1, 2 … · limit: products per page (default 24, at most 60).
// Returns { items, page, has_more, categories } (categories: every category that has something to sell, for the filter chips).
export async function searchItems(
  db,
  branchId,
  { q: query = '', category = '', page = 0, limit = 24 } = {},
) {
  const term = String(query).trim().toLowerCase().replace(/[%_]/g, '');
  const lim = Math.min(60, Math.max(1, Number(limit) || 24));
  const pg = Math.min(500, Math.max(0, Math.floor(Number(page)) || 0));
  // the till lists only what this branch has: a product is shown when at least one of its variants is in stock here
  const where = ['p.is_active = 1', `NOT ${UPCOMING_SQL}`, PRICED, HELD_HERE];
  const params = [nowIso(), branchId];
  if (term) {
    where.push(
      `(LOWER(p.name) LIKE ? OR LOWER(COALESCE(v.sku, '')) LIKE ? OR EXISTS (SELECT 1 FROM variant_barcodes b WHERE b.variant_id = v.id AND LOWER(b.barcode) = ?))`,
    );
    params.push(`%${term}%`, `%${term}%`, term);
  }
  const cat = String(category || '')
    .trim()
    .slice(0, 100);
  if (cat) {
    where.push('c.name = ?');
    params.push(cat);
  }
  const from = `FROM product_variants v JOIN products p ON p.id = v.product_id JOIN categories c ON c.id = p.category_id LEFT JOIN product_launch l ON l.product_id = p.id WHERE ${where.join(' AND ')}`;
  const ids = await db.all(
    `SELECT p.id, p.name ${from} GROUP BY p.id, p.name ORDER BY p.name, p.id LIMIT ? OFFSET ?`,
    [...params, lim + 1, pg * lim],
  );
  const hasMore = ids.length > lim;
  const pageIds = ids.slice(0, lim).map((id) => id.id);
  let items = [];
  if (pageIds.length) {
    const rows = await db.all(
      `${ITEM_SQL} WHERE ${where.join(' AND ')} AND p.id IN (${pageIds.map(() => '?').join(',')}) ORDER BY p.name, p.id, v.color, v.size`,
      [branchId, ...params, ...pageIds],
    );
    items = rows.map(mapItem);
  }
  const categories = (
    await db.all(
      `SELECT DISTINCT c.name, c.sort_order FROM categories c JOIN products p ON p.category_id = c.id LEFT JOIN product_launch l ON l.product_id = p.id WHERE p.is_active = 1 AND NOT ${UPCOMING_SQL} AND ${HELD_HERE} ORDER BY c.sort_order, c.name`,
      [nowIso(), branchId],
    )
  ).map((item) => item.name);
  return { items, page: pg, has_more: hasMore, categories };
}

export async function itemByBarcode(db, branchId, code) {
  const hit = await findByBarcode(db, code);
  if (!hit) throw notFound('No item has this barcode');
  const row = await db.first(
    `${ITEM_SQL} WHERE v.id = ? AND p.is_active = 1 AND NOT ${UPCOMING_SQL} AND ${PRICED}`,
    [branchId, hit.variant_id, nowIso()],
  );
  if (!row) throw notFound('No item has this barcode');
  return mapItem(row);
}
