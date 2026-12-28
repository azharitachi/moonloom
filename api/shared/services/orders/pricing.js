// Loads the real variants (with prices and stock) for the cart lines and totals them.
import { badRequest } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { UPCOMING_SQL } from '../products/launch.js';
import { optionText, parseExtra } from '../../lib/options.js';
import * as restaurant from '../restaurant/index.js';

// strict: refuse unavailable / short-stock items (checkout). Not strict: quietly skip them (cart preview).
export async function priceLines(db, lines, { strict = true } = {}) {
  const ids = [...new Set(lines.map((line) => line.variantId))];
  const rows = await db.all(
    `SELECT v.id AS variant_id, v.size, v.color, v.extra, v.stock, p.id AS product_id, p.name, COALESCE(v.price, p.price) AS price, COALESCE(v.cost_price, p.cost_price) AS cost_price, p.tax_rate, p.is_active, (p.price_on_request + v.price_on_request) AS on_request,
       CASE WHEN ${UPCOMING_SQL} THEN 1 ELSE 0 END AS upcoming
     FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN product_launch l ON l.product_id = p.id
     WHERE v.id IN (${ids.map(() => '?').join(',')})`,
    [nowIso(), ...ids],
  );
  const byId = new Map(rows.map((row) => [row.variant_id, row]));

  // Same variant listed twice? Merge so the stock check is correct.
  const qtyByVariant = new Map();
  for (const line of lines)
    qtyByVariant.set(line.variantId, (qtyByVariant.get(line.variantId) || 0) + line.qty);

  const items = [];
  const problems = []; // what is wrong with a cart line, so the cart can say so before checkout (reason: gone | soon | low)
  for (const [variantId, qty] of qtyByVariant) {
    const result = byId.get(variantId);
    if (!result || !result.is_active) {
      if (strict) throw badRequest('One of the items in your cart is no longer available');
      problems.push({ variantId, reason: 'gone' });
      continue;
    }
    // not on sale yet (including "price to be announced"): it cannot be bought, whatever the browser sends
    if (Number(result.upcoming)) {
      if (strict) throw badRequest(`"${result.name}" is not on sale yet`);
      problems.push({ variantId, reason: 'soon' });
      continue;
    }
    // "contact for price": there is no price to charge, whatever the browser sends
    if (Number(result.on_request)) {
      if (strict)
        throw badRequest(`"${result.name}" has no price: please contact the store to buy it`);
      problems.push({ variantId, reason: 'quote' });
      continue;
    }
    if (strict && result.stock < qty) {
      if ((await restaurant.getConfig(db)).enabled)
        throw badRequest(`"${result.name}" is not available right now`); // a menu has no stock to count
      const option = optionText(result, null, { sizeFirst: true, glue: ', ' });
      throw badRequest(
        `Only ${Math.max(0, result.stock)} left of "${result.name}"${option ? ` (${option})` : ''}`,
      );
    }
    if (result.stock < qty)
      problems.push({ variantId, reason: 'low', stock: Math.max(0, result.stock) });
    items.push({ ...result, extra: parseExtra(result.extra), qty });
  }
  // base_price is the regular price; promotions are applied on top by services/discounts
  const priced = items.map((item) => ({ ...item, base_price: item.price }));
  const subtotal = priced.reduce((sum, item) => sum + item.price * item.qty, 0);
  return { items: priced, subtotal, problems };
}

export function shippingFor(subtotal, settings) {
  const fee = Number(settings.shipping_fee) || 0;
  const freeOver = Number(settings.free_shipping_over) || 0;
  return freeOver > 0 && subtotal >= freeOver ? 0 : fee;
}
