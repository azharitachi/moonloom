// Which products the till may discount, and by how much. A store-wide maximum sits on top (till settings).
// No rule = the store-wide maximum. A rule of 0 = this product is never discounted at the till.
import { badRequest, notFound } from '../../lib/http.js';

export async function listRules(db) {
  const rows = await db.all(
    `SELECT r.product_id, r.max_pct, p.name FROM pos_product_discount r JOIN products p ON p.id = r.product_id ORDER BY p.name`,
  );
  return rows.map((row) => ({
    product_id: row.product_id,
    name: row.name,
    max_pct: Number(row.max_pct),
  }));
}

// maxPct null removes the rule (the store-wide maximum applies again).
export async function setRule(db, productId, maxPct) {
  if (!(await db.first('SELECT id FROM products WHERE id = ?', [productId])))
    throw notFound('Product not found');
  if (maxPct === null || maxPct === undefined || maxPct === '') {
    await db.run('DELETE FROM pos_product_discount WHERE product_id = ?', [productId]);
    return null;
  }
  const pct = Number(maxPct);
  if (!Number.isInteger(pct) || pct < 0 || pct > 100)
    throw badRequest('The limit must be a whole number from 0 to 100');
  await db.run(
    `INSERT INTO pos_product_discount (product_id, max_pct) VALUES (?, ?) ON CONFLICT (product_id) DO UPDATE SET max_pct = excluded.max_pct`,
    [productId, pct],
  );
  return pct;
}

export async function searchForRules(db, term) {
  const query = String(term || '')
    .trim()
    .toLowerCase()
    .replace(/[%_]/g, '')
    .slice(0, 60);
  if (!query) return [];
  const rows = await db.all(
    `SELECT p.id, p.name FROM products p WHERE LOWER(p.name) LIKE ? ORDER BY p.name LIMIT 12`,
    [`%${query}%`],
  );
  return rows;
}

// How much may come off this bill by hand? Each line can lose at most min(store max, its product's own limit) of its price after
// promotions. Returns { amount, blocked, reason }; blocked lists the product names that may not be discounted at all.
export async function discountCeiling(db, priced, afterPromo, storeMax) {
  const lines = priced.lines;
  const ids = [...new Set(lines.map((line) => line.product_id))];
  const rows = ids.length
    ? await db.all(
        `SELECT product_id, max_pct FROM pos_product_discount WHERE product_id IN (${ids.map(() => '?').join(',')})`,
        ids,
      )
    : [];
  const own = new Map(rows.map((row) => [row.product_id, Number(row.max_pct)]));
  const gross = lines.reduce((total, line) => total + line.price * line.qty, 0) || 1;
  // bundle and order promotions are spread over the lines in proportion, so the lines add up to the bill
  const scale = afterPromo / gross;
  let amount = 0;
  const blocked = [];
  const caps = new Map();
  for (const line of lines) {
    const cap = Math.min(storeMax, own.has(line.product_id) ? own.get(line.product_id) : 100);
    caps.set(line.variant_id, cap);
    if (own.get(line.product_id) === 0 && !blocked.includes(line.name)) blocked.push(line.name);
    amount += (line.price * line.qty * scale * cap) / 100;
  }
  amount = Math.floor(amount + 1e-9);
  let reason = '';
  if (storeMax < 100) reason = `The shop allows at most ${storeMax}% off.`;
  if (blocked.length)
    reason = `${reason} ${blocked.join(', ')} cannot be discounted at the till.`.trim();
  if (amount <= 0 && !reason) reason = 'Nothing on this bill can be discounted.';
  return { amount, blocked, reason, caps };
}
