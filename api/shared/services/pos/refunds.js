// Refunds at the counter: whole or part, back to the customer in the way they paid, with stock put back.
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import * as orders from '../../repos/orderRepo.js';
import { branchStockStatements } from '../fulfilment/index.js';
import { restoreForOrder } from '../stock/ledger.js';
import * as loyalty from '../loyalty/index.js';
import { requireShift } from './shifts.js';
import { receipt, saleOf } from './receipts.js';
import { MAX_LINES, MAX_QTY, METHODS, cleanText, intIn, sum } from './shared.js';
import { checkPin, needsManager } from './settings.js';
import { failIf } from '../../db/guard.js';

// ---- refunds at the counter -----------------------------------------------------------------------------------------------------
export async function refundSale(db, cashier, orderId, body = {}) {
  const shift = await requireShift(db, cashier);
  const sale = await saleOf(db, cashier, orderId).catch(() => {
    throw notFound('Sale not found');
  });
  if (sale.status === 'returned') throw badRequest('This sale was already fully refunded');
  const reason = cleanText(body.reason, 'Reason', { max: 200, required: true });
  if (reason.length < 2) throw badRequest('Reason is required');
  const { method } = body;
  if (!METHODS.includes(method))
    throw badRequest('Choose how the money goes back: cash, card or wallet');
  if (sale.payments.length && !sale.payments.some((payment) => payment.method === method))
    throw badRequest(`This sale was not paid by ${method}. Refund it the way it was paid.`);
  const restock = body.restock === undefined ? true : !!body.restock;
  if (!Array.isArray(body.items) || !body.items.length)
    throw badRequest('Choose what is being returned');
  if (body.items.length > MAX_LINES) throw badRequest('Too many lines');

  let approvedBy = null;
  if (!cashier.canRefund) {
    if (body.managerPin === undefined || body.managerPin === '')
      throw needsManager('refund', "Refunds need the manager's PIN");
    await checkPin(db, cashier, body.managerPin, 'refund');
    approvedBy = 'manager';
  }

  const byId = new Map(sale.items.map((item) => [item.id, item]));
  const want = new Map();
  for (const item of body.items) {
    const it = byId.get(item?.orderItemId);
    if (!it) throw badRequest('One of the items is not part of this sale');
    want.set(it.id, (want.get(it.id) || 0) + intIn(item.qty, 'Quantity', { min: 1, max: MAX_QTY }));
  }
  // what was really paid per rupee of goods: after discounts, plus any tax added on top (not the till fee)
  const ratio = sale.subtotal > 0 ? (sale.total - sale.fee) / sale.subtotal : 1;
  const lines = [];
  for (const [id, qty] of want) {
    const it = byId.get(id);
    const left = it.qty - it.refunded_qty;
    if (qty > left)
      throw badRequest(
        left <= 0
          ? `"${it.name}" was already refunded`
          : `Only ${left} of "${it.name}" can still be refunded`,
      );
    lines.push({ it, qty, amount: Math.floor(it.price * qty * ratio) });
  }
  let amount = sum(lines, (line) => line.amount);
  const allBack = sale.items.every(
    (item) => item.qty - item.refunded_qty - (want.get(item.id) || 0) === 0,
  );
  if (allBack) amount = sale.total - sale.refunded_total; // the last refund returns exactly what is left, so rounding never leaves coins behind
  if (amount < 0 || amount > sale.total - sale.refunded_total)
    throw badRequest('That is more than was paid');

  const rid = newId();
  const now = nowIso();
  const variantOf = new Map(
    (await db.all('SELECT id, variant_id FROM order_items WHERE order_id = ?', [orderId])).map(
      (item) => [item.id, item.variant_id],
    ),
  );
  const stmts = [
    [
      `INSERT INTO pos_refunds (id, order_id, shift_id, branch_id, cashier_id, cashier_name, amount, method, reason, restocked, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        rid,
        orderId,
        shift.id,
        cashier.branch.id,
        cashier.id,
        cashier.name,
        amount,
        method,
        reason,
        restock ? 1 : 0,
        approvedBy,
        now,
      ],
    ],
    ...lines.flatMap((line) =>
      failIf(
        '(SELECT COALESCE(SUM(qty), 0) FROM pos_refund_items WHERE order_item_id = ?) + ? > ?',
        [line.it.id, line.qty, line.it.qty],
      ),
    ), // two tills refunding the same item
    ...lines.map((line) => [
      'INSERT INTO pos_refund_items (refund_id, order_item_id, variant_id, qty, amount) VALUES (?, ?, ?, ?, ?)',
      [rid, line.it.id, variantOf.get(line.it.id), line.qty, line.amount],
    ]),
  ];
  if (restock) {
    const back = lines.map((line) => ({ variant_id: variantOf.get(line.it.id), qty: line.qty }));
    stmts.push(
      ...back.map((item) => [
        'UPDATE product_variants SET stock = stock + ? WHERE id = ?',
        [item.qty, item.variant_id],
      ]),
      ...branchStockStatements(cashier.branch.id, back, -1, {
        kind: 'return',
        ref: { type: 'order', id: orderId },
        note: 'Refund at the till',
        by: { id: cashier.id, name: cashier.name },
      }),
      ...(await restoreForOrder(db, cashier.branch.id, orderId, back)),
    );
  }
  if (allBack)
    stmts.push(
      ['UPDATE orders SET status = ? WHERE id = ?', ['returned', orderId]],
      orders.eventStatement(orderId, 'returned', now),
    );
  stmts.push(
    ...(await loyalty.undoByMoney(
      db,
      orderId,
      sale.refunded_total + amount,
      allBack,
      cashier.name,
    )),
  );
  await db.batch(stmts);
  return {
    refund: { id: rid, amount, method, restocked: restock },
    receipt: await receipt(db, orderId),
  };
}
