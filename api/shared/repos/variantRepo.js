// A product's variants (size, colour, price, stock) and the statements that keep them in step with the form.
import { newId } from '../lib/ids.js';
import { barcodeStatements } from '../services/products/barcodes.js';
import { extraJson, withExtra } from '../lib/options.js';

// cost: include the purchase price (admin only)
export const forProduct = async (db, productId, { cost = false } = {}) =>
  (
    await db.all(
      `SELECT id, size, color, extra, sku, stock, price, price_on_request${cost ? ', cost_price, (SELECT barcode FROM variant_barcodes b WHERE b.variant_id = product_variants.id LIMIT 1) AS barcode' : ''} FROM product_variants WHERE product_id = ? ORDER BY color, size`,
      [productId],
    )
  ).map((row) => withExtra({ ...row, price_on_request: !!row.price_on_request }));

// Statements that make the product's variants equal to `variants`
// (updates existing ids, inserts new ones, deletes the rest).
// keepStock (stores with branches): the product form and the Excel import do not set stock, the branches do. Existing variants keep
// their stock; new ones start at 0 until a branch has some.
export function syncStatements(productId, variants, { keepStock = false } = {}) {
  const withIds = variants.map((variant) => ({ ...variant, id: variant.id || newId() }));
  const keep = withIds.map((withId) => withId.id);
  const del = keep.length
    ? [
        `DELETE FROM product_variants WHERE product_id = ? AND id NOT IN (${keep.map(() => '?').join(',')})`,
        [productId, ...keep],
      ]
    : ['DELETE FROM product_variants WHERE product_id = ?', [productId]];

  const upserts = withIds.map((withId) => [
    `INSERT INTO product_variants (id, product_id, size, color, extra, sku, stock, price, cost_price, price_on_request) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET size = excluded.size, color = excluded.color, extra = excluded.extra,
       sku = excluded.sku, stock = ${keepStock ? 'product_variants.stock' : 'excluded.stock'}, price = excluded.price, cost_price = excluded.cost_price,
       price_on_request = excluded.price_on_request
     WHERE product_variants.product_id = excluded.product_id`,
    [
      withId.id,
      productId,
      withId.size,
      withId.color,
      extraJson(withId.extra),
      withId.sku || null,
      keepStock ? 0 : withId.stock,
      withId.price ?? null,
      withId.cost_price ?? null,
      withId.price_on_request ? 1 : 0,
    ],
  ]);
  // a barcode is only touched when the caller sent one (undefined = leave the old one); null / '' removes it
  const codes = withIds
    .filter((withId) => withId.barcode !== undefined)
    .flatMap((withId) => barcodeStatements(withId.id, withId.barcode));
  return [del, ...upserts, ...codes];
}
