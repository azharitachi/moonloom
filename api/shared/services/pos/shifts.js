// A cashier's shift: opening it with a float, the running totals, and closing it by counting the drawer.
import { conflict, notFound, HttpError } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import { METHODS, cleanText, intIn, sum } from './shared.js';

// ---- shifts ----------------------------------------------------------------------------------------------------------------------
export const openShiftOf = (db, cashierId) =>
  db.first('SELECT * FROM pos_shifts WHERE cashier_id = ? AND closed_at IS NULL', [cashierId]);

export async function requireShift(db, cashier) {
  const currentOpenShift = await openShiftOf(db, cashier.id);
  if (!currentOpenShift) throw new HttpError(409, 'Open your shift first', { code: 'no_shift' });
  return currentOpenShift;
}

export async function openShift(db, cashier, body = {}) {
  const openingCash = intIn(body.openingCash ?? 0, 'Opening cash');
  if (await openShiftOf(db, cashier.id)) throw conflict('You already have an open shift');
  const id = newId();
  try {
    await db.run(
      'INSERT INTO pos_shifts (id, branch_id, branch_name, cashier_id, cashier_name, opened_at, opening_cash) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, cashier.branch.id, cashier.branch.name, cashier.id, cashier.name, nowIso(), openingCash],
    );
  } catch (error) {
    if (await openShiftOf(db, cashier.id)) throw conflict('You already have an open shift');
    throw error;
  }
  return shiftSummary(db, await db.first('SELECT * FROM pos_shifts WHERE id = ?', [id]));
}

export async function shiftSummary(db, shift) {
  const sales = await db.all(
    'SELECT s.order_id, o.total, o.status, s.manual_discount, s.change_due FROM pos_sales s JOIN orders o ON o.id = s.order_id WHERE s.shift_id = ?',
    [shift.id],
  );
  const pays = await db.all(
    'SELECT p.method, p.amount FROM pos_payments p JOIN pos_sales s ON s.order_id = p.order_id WHERE s.shift_id = ?',
    [shift.id],
  );
  const refunds = await db.all('SELECT amount, method FROM pos_refunds WHERE shift_id = ?', [
    shift.id,
  ]);
  const by = (list, match) =>
    sum(
      list.filter((item) => item.method === match),
      (item) => item.amount,
    );
  const cashSales = by(pays, 'cash');
  const cashRefunds = by(refunds, 'cash');
  const expected = Number(shift.opening_cash) + cashSales - cashRefunds;
  return {
    id: shift.id,
    branch_id: shift.branch_id,
    branch_name: shift.branch_name,
    cashier_id: shift.cashier_id,
    cashier_name: shift.cashier_name,
    opened_at: shift.opened_at,
    closed_at: shift.closed_at || null,
    status: shift.closed_at ? 'closed' : 'open',
    note: shift.note || null,
    opening_cash: Number(shift.opening_cash),
    sales_count: sales.length,
    sales_total: sum(sales, (sale) => sale.total),
    by_method: Object.fromEntries(METHODS.map((method) => [method, by(pays, method)])),
    refunds_count: refunds.length,
    refunds_total: sum(refunds, (refund) => refund.amount),
    refunds_by_method: Object.fromEntries(METHODS.map((method) => [method, by(refunds, method)])),
    expected_cash: shift.closed_at ? Number(shift.expected_cash) : expected,
    counted_cash: shift.counted_cash == null ? null : Number(shift.counted_cash),
    difference:
      shift.counted_cash == null ? null : Number(shift.counted_cash) - Number(shift.expected_cash),
  };
}

async function closeShiftRow(db, shift, body) {
  if (shift.closed_at) throw conflict('This shift is already closed');
  const counted = intIn(body.countedCash, 'Counted cash');
  const live = await shiftSummary(db, shift);
  const diff = counted - live.expected_cash;
  const note = cleanText(body.note, 'Note', { max: 300 });
  if (diff !== 0 && !note)
    throw new HttpError(
      400,
      `The drawer is ${diff > 0 ? 'over' : 'short'} by Rs. ${Math.abs(diff)}. Add a short note to explain it.`,
      { code: 'note_required', expected: live.expected_cash, difference: diff },
    );
  const result = await db.run(
    'UPDATE pos_shifts SET closed_at = ?, expected_cash = ?, counted_cash = ?, note = ? WHERE id = ? AND closed_at IS NULL',
    [nowIso(), live.expected_cash, counted, note || null, shift.id],
  );
  if (result?.changes === 0) throw conflict('This shift is already closed');
  return shiftSummary(db, await db.first('SELECT * FROM pos_shifts WHERE id = ?', [shift.id]));
}

export const closeShift = async (db, cashier, body = {}) =>
  closeShiftRow(db, await requireShift(db, cashier), body);

// The owner can close a shift that was left open (a cashier who forgot, or whose login was removed).
export async function closeShiftById(db, id, body = {}) {
  const shift = await db.first('SELECT * FROM pos_shifts WHERE id = ?', [id]);
  if (!shift) throw notFound('Shift not found');
  return closeShiftRow(db, shift, body);
}
