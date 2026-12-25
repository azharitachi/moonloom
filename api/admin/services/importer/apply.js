// Writes an import plan to the database in safe batches.
import { newId, nowIso } from '../../../shared/lib/ids.js';
import * as productFilters from '../../../shared/repos/productFilterRepo.js';
import * as settingsRepo from '../../../shared/repos/settingsRepo.js';
import * as variants from '../../../shared/repos/variantRepo.js';
import { saveConfig } from '../../../shared/services/siteConfig/index.js';
import { launchStatements } from '../../../shared/services/products/launch.js';
import { flagStatements } from '../../../shared/services/rx/index.js';
import { getMode, recomputeSql } from '../../../shared/services/fulfilment/index.js';
import { trackingOn, reconcileBatches } from '../../../shared/services/stock/ledger.js';
import { setProductExpiry } from '../stock/ops.js';
import { applyDiscounts } from './extras.js';
import { applyFbr } from './fbr.js';

const CHUNK = 50;

// SQL for one whole plan, in dependency order (categories -> filters -> products -> variants -> links).
function buildStatements(plan) {
  const list = [];
  if (plan.replace) {
    list.push(
      ['DELETE FROM product_filter_values', []],
      ['DELETE FROM branch_stock', []],
      ['DELETE FROM product_variants', []],
      ['DELETE FROM product_launch', []],
      ['DELETE FROM product_rx', []],
      ['DELETE FROM product_notify', []],
      ['DELETE FROM product_reviews', []],
      ['DELETE FROM products', []],
      ['DELETE FROM categories', []],
    );
  }
  if (plan.replaceFilters) {
    list.push(
      ['DELETE FROM product_filter_values', []],
      [
        "DELETE FROM filter_values WHERE filter_id IN (SELECT id FROM filters WHERE type = 'custom')",
        [],
      ],
      ["DELETE FROM filters WHERE type = 'custom'", []],
    );
  }
  for (const category of plan.categories) {
    list.push(
      category.isNew
        ? [
            'INSERT INTO categories (id, name, slug, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)',
            [
              category.id,
              category.name,
              category.slug,
              category.image_url,
              category.sort_order,
              category.is_active,
            ],
          ]
        : [
            'UPDATE categories SET name = ?, image_url = ?, sort_order = ?, is_active = ? WHERE id = ?',
            [
              category.name,
              category.image_url,
              category.sort_order,
              category.is_active,
              category.id,
            ],
          ],
    );
  }
  for (const filter of plan.filters) {
    if (filter.isNew)
      list.push([
        "INSERT INTO filters (id, slug, label, type, display, sort_order, is_active, collapsed) VALUES (?, ?, ?, 'custom', ?, ?, ?, ?)",
        [
          filter.id,
          filter.slug,
          filter.label,
          filter.display,
          filter.order,
          filter.active,
          filter.collapsed,
        ],
      ]);
    else if (filter.touched && !filter.builtin)
      list.push([
        'UPDATE filters SET display = ?, is_active = ?, collapsed = ? WHERE id = ?',
        [filter.display, filter.active, filter.collapsed, filter.id],
      ]);
    filter.values.forEach((value, index) => {
      if (value.isNew)
        list.push([
          'INSERT INTO filter_values (id, filter_id, label, slug, swatch, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
          [value.id, filter.id, value.label, value.slug, value.swatch, index],
        ]);
      else if (value.changed)
        list.push(['UPDATE filter_values SET swatch = ? WHERE id = ?', [value.swatch, value.id]]);
    });
  }
  const created = nowIso();
  plan.products.forEach((product, index) => {
    const images = JSON.stringify(product.images);
    if (product.isNew) {
      // newest rows first in "newest" sort: spread created_at by a millisecond per row
      const at = new Date(Date.parse(created) - index).toISOString();
      list.push([
        'INSERT INTO products (id, category_id, name, slug, description, price, compare_at_price, cost_price, images, is_active, is_featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          product.id,
          product.category_id,
          product.name,
          product.slug,
          product.description,
          product.price,
          product.compare_at_price,
          product.cost_price ?? null,
          images,
          product.is_active,
          product.is_featured,
          at,
        ],
      ]);
    } else {
      list.push([
        'UPDATE products SET category_id = ?, name = ?, description = ?, price = ?, compare_at_price = ?, cost_price = COALESCE(?, cost_price), images = ?, is_active = ?, is_featured = ? WHERE id = ?',
        [
          product.category_id,
          product.name,
          product.description,
          product.price,
          product.compare_at_price,
          product.cost_price ?? null,
          images,
          product.is_active,
          product.is_featured,
          product.id,
        ],
      ]);
    }
    if (plan.taxOn && product.store_tax_rate !== undefined)
      list.push([
        'UPDATE products SET tax_rate = ? WHERE id = ?',
        [product.store_tax_rate, product.id],
      ]);
    if (product.launch !== undefined) list.push(...launchStatements(product.id, product.launch)); // undefined = the sheet has no launch columns: leave as is
    list.push(
      ...flagStatements(
        product.id,
        product.rx_required === undefined ? undefined : !!product.rx_required,
      ),
    );
    const sync = variants.syncStatements(product.id, product.variants, {
      keepStock: !!plan.keepStock,
    });
    list.push(...(product.isNew ? sync.slice(1) : sync)); // new product: nothing to delete
    for (const variant of product.variants) {
      for (const item of variant.branchStock || []) {
        const [text, col] =
          item.type === 'warehouse'
            ? ['warehouse_stock', 'warehouse_id']
            : ['branch_stock', 'branch_id'];
        if (plan.ledger) {
          // the history gets an "opening" row with the difference
          const cur = `COALESCE((SELECT stock FROM ${text} WHERE ${col} = ? AND variant_id = ?), 0)`;
          list.push([
            `INSERT INTO stock_movements (id, at, loc_type, loc_id, variant_id, delta, kind, note, by_name) SELECT ?, ?, ?, ?, ?, ? - ${cur}, 'opening', 'Set by a file import', 'Import' WHERE ? <> ${cur}`,
            [
              newId(),
              created,
              item.type || 'branch',
              item.branch_id,
              variant.id,
              item.stock,
              item.branch_id,
              variant.id,
              item.stock,
              item.branch_id,
              variant.id,
            ],
          ]);
        }
        list.push([
          `INSERT INTO ${text} (${col}, variant_id, stock) VALUES (?, ?, ?) ON CONFLICT (${col}, variant_id) DO UPDATE SET stock = excluded.stock`,
          [item.branch_id, variant.id, item.stock],
        ]);
      }
      if (variant.branchStock?.some((item) => item.type !== 'warehouse'))
        list.push([recomputeSql(' WHERE id = ?'), [variant.id]]);
    }
    if (plan.touchValues)
      list.push(
        ...(product.isNew
          ? productFilters.syncStatements(product.id, product.valueIds).slice(1)
          : productFilters.syncStatements(product.id, product.valueIds)),
      );
  });
  return list;
}

export async function applyPlan(db, plan) {
  if (plan.config) await saveConfig(db, plan.config);
  if (Object.keys(plan.settings).length) await settingsRepo.setMany(db, plan.settings);
  plan.keepStock = (await getMode(db)).enabled; // stores with branches: stock comes from the branches, not from the sheet
  plan.ledger = await trackingOn(db); // with stock tracking, every stock change leaves a row in the history
  const statements = [...(plan.pre || []), ...buildStatements(plan), ...(plan.post || [])];
  for (let index = 0; index < statements.length; index += CHUNK)
    await db.batch(statements.slice(index, index + CHUNK));
  if (plan.ledger) {
    for (const item of plan.expiry || []) await setProductExpiry(db, item.id, item.on); // new expiry products: today's stock becomes one batch
    const touched = plan.products.flatMap((product) =>
      product.variants
        .filter((variant) => variant.branchStock?.length)
        .map((variant) => variant.id),
    );
    if (touched.length) await reconcileBatches(db, touched);
  }
  await applyFbr(db, plan.fbr);
  if (plan.discounts) await applyDiscounts(db, plan.discounts, { replace: plan.replace });
  return statements.length;
}
