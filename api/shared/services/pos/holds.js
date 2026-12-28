// Held carts: park a customer's cart and come back to it.
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import { UPCOMING_SQL } from '../products/launch.js';
import { cleanText, sum } from './shared.js';
import { parseDiscount, parseLines } from './cart.js';
import { ITEM_SQL, PRICED, mapItem } from './items.js';

// ---- held carts ---------------------------------------------------------------------------------------------------------------------------
export async function listHolds(db, cashier) {
  const rows = await db.all(
    'SELECT id, label, cart, cashier_id, created_at FROM pos_holds WHERE branch_id = ? ORDER BY created_at',
    [cashier.branch.id],
  );
  return {
    items: rows.map((row) => {
      let object = {};
      try {
        object = JSON.parse(row.cart);
      } catch {
        /* damaged */
      }
      return {
        id: row.id,
        label: row.label || '',
        created_at: row.created_at,
        count: sum(object.items || [], (item) => item.qty),
      };
    }),
  };
}

export async function holdCart(db, cashier, body = {}) {
  const items = parseLines(body.items);
  const label = cleanText(body.label, 'Label', { max: 40 });
  const row = await db.first(
    'SELECT CAST(COUNT(*) AS INTEGER) AS n FROM pos_holds WHERE branch_id = ?',
    [cashier.branch.id],
  );
  if (row.n >= 30) throw badRequest('Too many carts on hold. Finish or delete one first.');
  const cart = {
    items,
    discount: parseDiscount(body.discount),
    couponCode: typeof body.couponCode === 'string' ? body.couponCode.slice(0, 30) : '',
    customer: {
      name: cleanText(body.customer?.name, 'Customer name', { max: 100 }),
      phone: cleanText(body.customer?.phone, 'Customer phone', { max: 20 }),
    },
  };
  const id = newId();
  await db.run(
    'INSERT INTO pos_holds (id, branch_id, cashier_id, label, cart, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [id, cashier.branch.id, cashier.id, label || null, JSON.stringify(cart), nowIso()],
  );
  return { id };
}

async function holdRow(db, cashier, id) {
  const row = await db.first('SELECT * FROM pos_holds WHERE id = ? AND branch_id = ?', [
    id,
    cashier.branch.id,
  ]);
  if (!row) throw notFound('That held cart is gone (it may have been resumed on another till)');
  return row;
}

export async function resumeHold(db, cashier, id) {
  const currentHoldRow = await holdRow(db, cashier, id);
  const del = await db.run('DELETE FROM pos_holds WHERE id = ?', [id]);
  if (del?.changes === 0)
    throw notFound('That held cart is gone (it may have been resumed on another till)');
  let cart = {};
  try {
    cart = JSON.parse(currentHoldRow.cart);
  } catch {
    /* damaged */
  }
  const ids = (cart.items || []).map((item) => item.variantId);
  const rows = ids.length
    ? await db.all(
        `${ITEM_SQL} WHERE v.id IN (${ids.map(() => '?').join(',')}) AND p.is_active = 1 AND NOT ${UPCOMING_SQL} AND ${PRICED}`,
        [cashier.branch.id, ...ids, nowIso()],
      )
    : [];
  return { cart: { label: currentHoldRow.label || '', ...cart }, lines: rows.map(mapItem) }; // lines: what each item is now (name, price, stock here); an item no longer sold is missing
}

export async function dropHold(db, cashier, id) {
  await holdRow(db, cashier, id);
  await db.run('DELETE FROM pos_holds WHERE id = ?', [id]);
}
