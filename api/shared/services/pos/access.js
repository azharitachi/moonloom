// Is the till switched on, and who is the cashier making this request.
import { forbidden, notFound } from '../../lib/http.js';
import { getMode } from '../fulfilment/index.js';

// ---- is it on? ----------------------------------------------------------------------------------------------------------------
export async function getPosMode(db) {
  let row = null;
  try {
    row = await db.first('SELECT pos_enabled, max_cashiers FROM store_pos WHERE id = 1');
  } catch {
    /* table not created yet */
  }
  const branches = (await getMode(db)).enabled;
  return {
    enabled: branches && !!Number(row?.pos_enabled),
    switched: !!Number(row?.pos_enabled),
    max: Number(row?.max_cashiers) || 0,
    branches,
  };
}

export async function requirePos(db) {
  if (!(await getPosMode(db)).enabled) throw notFound('The till is not turned on for this store.');
}

// ---- who is at the till --------------------------------------------------------------------------------------------------------
// Checked on every request, so removing a cashier or pausing a branch takes effect at once.
export async function cashierOf(db, user) {
  if (user?.role !== 'cashier') throw forbidden('Cashiers only');
  await requirePos(db);
  const row = await db.first(
    `SELECT c.user_id, c.branch_id, c.max_discount_pct, c.can_refund, u.name, u.email, b.name AS branch_name, b.address, b.city, b.phone, b.is_active
     FROM pos_cashiers c JOIN users u ON u.id = c.user_id JOIN branches b ON b.id = c.branch_id WHERE c.user_id = ?`,
    [user.id],
  );
  if (!row) throw forbidden('This login is not linked to a branch any more');
  if (!Number(row.is_active))
    throw forbidden('This branch is paused. Ask the owner to open it again.');
  return {
    id: row.user_id,
    name: row.name,
    email: row.email,
    branch: {
      id: row.branch_id,
      name: row.branch_name,
      address: row.address,
      city: row.city,
      phone: row.phone,
    },
    maxDiscountPct: Number(row.max_discount_pct),
    canRefund: !!Number(row.can_refund),
  };
}
