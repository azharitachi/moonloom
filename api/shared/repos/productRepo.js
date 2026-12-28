// Database access for products (the admin list, one product, create, update, delete).
import { assertFree } from '../services/products/barcodes.js';
import { getMode } from '../services/fulfilment/index.js';
import { newId, nowIso } from '../lib/ids.js';
import { buildOrder, buildWhere } from './productFilters.js';
import { mapProduct } from './productMapper.js';
import * as productFilters from './productFilterRepo.js';
import * as variants from './variantRepo.js';
import { launchStatements } from '../services/products/launch.js';
import { flagStatements } from '../services/rx/index.js';

// A product's own tax rate: undefined = leave as it is, null = the store rate, a number = that rate (0 = exempt).
const rateStatements = (id, rate) =>
  rate === undefined ? [] : [['UPDATE products SET tax_rate = ? WHERE id = ?', [rate, id]]];

const SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug,
    CAST((SELECT COALESCE(SUM(v.stock), 0) FROM product_variants v WHERE v.product_id = p.id) AS INTEGER) AS total_stock,
    (SELECT 1 FROM product_rx x WHERE x.product_id = p.id) AS rx_flag, l.product_id AS launch_flag, l.launch_at AS launch_at, l.price_tba AS launch_price_tba, l.teaser AS launch_teaser
  FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN product_launch l ON l.product_id = p.id`;

// Admin product list (storefront search lives in services/catalog).
export async function list(db, filters = {}, { cost = false } = {}) {
  const { sql, params } = buildWhere(filters);
  const limit = Math.min(filters.limit || 24, 200);
  const offset = ((filters.page || 1) - 1) * limit;
  const [rows, count] = await Promise.all([
    db.all(`${SELECT} ${sql} ORDER BY ${buildOrder(filters.sort)} LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      offset,
    ]),
    db.first(
      `SELECT CAST(COUNT(*) AS INTEGER) AS n FROM products p JOIN categories c ON c.id = p.category_id ${sql}`,
      params,
    ),
  ]);
  return {
    items: rows.map((row) => mapProduct(row, { cost })),
    total: count.n,
    page: filters.page || 1,
    limit,
  };
}

async function withDetails(db, row, { cost = false } = {}) {
  const product = mapProduct(row, { cost });
  if (!product) return null;
  [product.variants, product.value_ids] = await Promise.all([
    variants.forProduct(db, product.id, { cost }),
    productFilters.valueIdsFor(db, product.id),
  ]);
  return product;
}

export const findBySlug = async (db, slug) =>
  withDetails(db, await db.first(`${SELECT} WHERE p.slug = ?`, [slug]));

// findById is for admin screens, so it includes the purchase price; findBySlug (storefront) never does
export const findById = async (db, id, opts = { cost: true }) =>
  withDetails(db, await db.first(`${SELECT} WHERE p.id = ?`, [id]), opts);

export async function create(db, data) {
  const id = newId();
  data.variants.forEach((variant) => {
    variant.id = variant.id || newId();
  });
  await assertFree(
    db,
    data.variants.map((variant) => ({ variantId: variant.id, barcode: variant.barcode })),
  );
  const keepStock = (await getMode(db)).enabled; // stores with branches: the branches hold the stock
  await db.batch([
    [
      `INSERT INTO products (id, category_id, name, slug, description, price, compare_at_price,
         cost_price, images, video_url, is_active, is_featured, created_at, price_on_request) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.category_id,
        data.name,
        data.slug,
        data.description,
        data.price,
        data.compare_at_price,
        data.cost_price,
        JSON.stringify(data.images),
        data.video_url || null,
        data.is_active,
        data.is_featured,
        nowIso(),
        data.price_on_request ? 1 : 0,
      ],
    ],
    ...variants.syncStatements(id, data.variants, { keepStock }),
    ...productFilters.syncStatements(id, data.value_ids),
    ...launchStatements(id, data.launch),
    ...flagStatements(id, data.rx_required === undefined ? undefined : !!data.rx_required),
    ...rateStatements(id, data.tax_rate),
  ]);
  return findById(db, id);
}

export async function update(db, id, data) {
  // a plain product saved without an id keeps its existing "Standard" variant (so its stock, orders and carts stay linked)
  const std = data.variants.length === 1 && data.variants[0];
  if (std && !std.id && std.size === 'Standard' && std.color === 'Standard') {
    const old = await db.first(
      "SELECT id FROM product_variants WHERE product_id = ? AND size = 'Standard' AND color = 'Standard'",
      [id],
    );
    if (old) std.id = old.id;
  }
  data.variants.forEach((variant) => {
    variant.id = variant.id || newId();
  });
  await assertFree(
    db,
    data.variants.map((variant) => ({ variantId: variant.id, barcode: variant.barcode })),
  );
  const keepStock = (await getMode(db)).enabled;
  await db.batch([
    [
      `UPDATE products SET category_id = ?, name = ?, slug = ?, description = ?, price = ?,
         compare_at_price = ?, cost_price = ?, images = ?, video_url = ?, is_active = ?, is_featured = ?, price_on_request = ?,
         archived_at = CASE WHEN ? = 1 THEN NULL ELSE archived_at END WHERE id = ?`,
      [
        data.category_id,
        data.name,
        data.slug,
        data.description,
        data.price,
        data.compare_at_price,
        data.cost_price,
        JSON.stringify(data.images),
        data.video_url || null,
        data.is_active,
        data.is_featured,
        data.price_on_request ? 1 : 0,
        data.is_active ? 1 : 0, // showing a product again takes it out of the archive
        id,
      ],
    ],
    ...variants.syncStatements(id, data.variants, { keepStock }),
    ...productFilters.syncStatements(id, data.value_ids),
    ...launchStatements(id, data.launch),
    ...flagStatements(id, data.rx_required === undefined ? undefined : !!data.rx_required),
    ...rateStatements(id, data.tax_rate),
  ]);
  return findById(db, id);
}

// A product that was ordered or booked is archived: hidden everywhere but kept, so order history, reports and returns still make sense.
// One that never was is deleted for good. Returns what happened: 'archived' or 'deleted'.
export async function remove(db, id) {
  const used = await db.first(
    `SELECT (SELECT COUNT(*) FROM order_items WHERE product_id = ?) + (SELECT COUNT(*) FROM appointments WHERE product_id = ?) AS n`,
    [id, id],
  );
  if (Number(used?.n) > 0) {
    await db.run('UPDATE products SET is_active = 0, archived_at = ? WHERE id = ?', [nowIso(), id]);
    return 'archived';
  }
  await db.run('DELETE FROM products WHERE id = ?', [id]);
  return 'deleted';
}
