// Recording a sale: payments that add up to the total, the prescription check, then the order, stock, loyalty and tax reporting.
import { failIf } from '../../db/guard.js';
import { badRequest, conflict, HttpError } from '../../lib/http.js';
import { newId, nowIso, uniqueOrderNumber } from '../../lib/ids.js';
import * as orders from '../../repos/orderRepo.js';
import * as discountRepo from '../../repos/discountRepo.js';
import { branchStockStatements, orderRowStatement } from '../fulfilment/index.js';
import { allocateForOrder } from '../stock/ledger.js';
import * as rx from '../rx/index.js';
import * as loyalty from '../loyalty/index.js';
import { METHODS, cleanText, intIn, sum } from './shared.js';
import { checkPin, needsManager } from './settings.js';
import { receipt } from './receipts.js';
import { requireShift } from './shifts.js';
import { priceCart } from './cart.js';

// ---- payments ----------------------------------------------------------------------------------------------------------------------
function parsePayments(list, total) {
  const pays = Array.isArray(list) ? list : [];
  if (pays.length > 6) throw badRequest('Too many payment lines');
  const parsed = pays.map((pay) => {
    if (!pay || !METHODS.includes(pay.method)) throw badRequest('Choose cash, card or wallet');
    return {
      method: pay.method,
      amount: intIn(pay.amount, 'Payment amount', { min: 1 }),
      reference: cleanText(pay.reference, 'Payment reference', { max: 60 }) || null,
    };
  });
  const cashIn = sum(
    parsed.filter((item) => item.method === 'cash'),
    (item) => item.amount,
  );
  const other = parsed.filter((item) => item.method !== 'cash');
  const otherSum = sum(other, (item) => item.amount);
  if (otherSum > total) throw badRequest('The card or wallet amount is more than the bill');
  const due = total - otherSum; // what cash has to cover
  if (cashIn < due)
    throw new HttpError(400, `Payment is short by Rs. ${due - cashIn}`, {
      code: 'short_payment',
      short: due - cashIn,
    });
  const change = cashIn - due;
  if (!parsed.length && total !== 0) throw badRequest('Add a payment');
  const applied = [
    ...(due > 0 ? [{ method: 'cash', amount: due, reference: null }] : []),
    ...other,
  ];
  return { applied, tendered: cashIn, change };
}

// Pharmacy: prescription-only items need a prescription. A saved, approved one is reused as it is; a new photo taken at
// the counter is approved by the pharmacist on duty, who types the manager PIN.
async function rxForSale(db, cashier, cart, body) {
  const id = typeof body.prescriptionId === 'string' ? body.prescriptionId : '';
  const names = cart.rx.map((item) => item.name);
  if (!id)
    throw new HttpError(
      400,
      `${names.length === 1 ? `"${names[0]}" needs` : 'Some items need'} a prescription. Take a photo of it or pick a saved one.`,
      { code: 'rx_required', products: names },
    );
  const row = await db.first('SELECT * FROM prescriptions WHERE id = ?', [id]);
  const bad = () =>
    badRequest('That prescription cannot be used. Take a new photo or pick another.');
  if (!row || row.status === 'rejected') throw bad();
  const now = nowIso();
  if (row.status === 'approved') {
    if (!row.valid_until || row.valid_until < now)
      throw badRequest('That prescription has expired. Take a new photo.');
    return {
      statements: (orderId) => [
        [
          'INSERT INTO order_prescriptions (order_id, prescription_id) VALUES (?, ?)',
          [orderId, row.id],
        ],
        [
          'INSERT INTO order_rx (order_id, status, updated_at) VALUES (?, ?, ?)',
          [orderId, 'approved', now],
        ],
      ],
    };
  }
  const linked = await db.first(
    'SELECT 1 AS x FROM order_prescriptions WHERE prescription_id = ?',
    [row.id],
  );
  if (row.source !== 'pos' || row.branch_id !== cashier.branch.id || linked) throw bad();
  if (body.managerPin === undefined || body.managerPin === '')
    throw needsManager(
      'prescription',
      'The pharmacist on duty must check this prescription and type the manager PIN.',
    );
  await checkPin(db, cashier, body.managerPin, 'prescription');
  const until = new Date(Date.now() + rx.DEFAULT_VALID_DAYS * 86400000).toISOString();
  return {
    statements: (orderId) => [
      [
        'INSERT INTO order_prescriptions (order_id, prescription_id) VALUES (?, ?)',
        [orderId, row.id],
      ],
      [
        "UPDATE prescriptions SET status = 'approved', reviewer_name = ?, reviewed_at = ?, valid_until = ? WHERE id = ? AND status = 'pending'",
        [`Pharmacist on duty (PIN), till of ${cashier.name}`, now, until, row.id],
      ],
      [
        'INSERT INTO order_rx (order_id, status, updated_at) VALUES (?, ?, ?)',
        [orderId, 'approved', now],
      ],
    ],
  };
}

// ---- recording a sale ---------------------------------------------------------------------------------------------------------------------
export async function createSale(db, cashier, body = {}) {
  const clientId = cleanText(body.clientId, 'Sale id', { max: 64, required: true });
  if (clientId.length < 8) throw badRequest('The sale id is too short');
  // the same sale sent twice (a double tap, a retry after a bad connection) is recorded once
  const dup = await db.first('SELECT order_id, branch_id FROM pos_sales WHERE client_id = ?', [
    clientId,
  ]);
  if (dup) {
    if (dup.branch_id !== cashier.branch.id) throw conflict('This sale id was already used');
    return { duplicate: true, receipt: await receipt(db, dup.order_id) };
  }
  const shift = await requireShift(db, cashier);
  const cart = await priceCart(db, cashier, body);
  const pay = parsePayments(body.payments, cart.total);
  const customerName = cleanText(body.customer?.name, 'Customer name', { max: 100 });
  const customerPhone = cleanText(body.customer?.phone, 'Customer phone', { max: 20 });
  if (customerPhone && !/^[0-9+\-\s]{7,20}$/.test(customerPhone))
    throw badRequest('The customer phone does not look right');
  const note = cleanText(body.note, 'Note', { max: 200 });
  const rxUse = cart.rx.length ? await rxForSale(db, cashier, cart, body) : null;

  const now = nowIso();
  const method = pay.applied.length > 1 ? 'split' : pay.applied[0]?.method || 'cash';
  const notes = [];
  if (cart.applied.length)
    notes.push(...cart.applied.map((item) => ({ name: item.name, amount: item.amount })));
  if (cart.manual > 0) notes.push({ name: 'Cashier discount', amount: cart.manual });
  if (cart.points.discount > 0)
    notes.push({ name: 'Loyalty points', amount: cart.points.discount });
  const order = {
    id: newId(),
    order_number: await uniqueOrderNumber(db),
    user_id: null,
    customer_name: customerName || 'Walk-in customer',
    email: '',
    phone: customerPhone || '-',
    address: 'At the counter',
    city: cashier.branch.city || '-',
    notes: note || null,
    payment_method: method,
    subtotal: cart.subtotal,
    shipping: cart.fee, // the FBR fee line (0 when there is none)
    total: cart.total,
    tax: cart.tax,
    tax_note: cart.taxNote,
    tax_included: cart.taxIncluded,
    discount: cart.promoDiscount + cart.manual + cart.points.discount,
    coupon_code: cart.code,
    discount_note: notes.length ? JSON.stringify(notes) : null,
    ip: null,
    created_at: now,
  };
  const branch = {
    id: cashier.branch.id,
    name: cashier.branch.name,
    phone: cashier.branch.phone,
    address: cashier.branch.address,
    city: cashier.branch.city,
  };
  // a phone number makes (or finds) the member; the sale then earns points for them
  const member = cart.points.phone
    ? cart.points.member ||
      (await loyalty.memberForPhone(db, cart.points.phone, customerName, { create: true }))
    : null;
  const batches = await allocateForOrder(
    db,
    branch.id,
    order.id,
    cart.lines.map((line) => ({ variant_id: line.variant_id, qty: line.qty, name: line.name })),
  );
  const statements = [
    ...orders.insertStatements(order, cart.lines),
    ['UPDATE orders SET status = ? WHERE id = ?', ['delivered', order.id]], // handed over on the spot
    orders.eventStatement(order.id, 'delivered', now),
    ...discountRepo.usedStatements(cart.usedIds),
    ...(member
      ? loyalty.saleStatements({
          memberId: member.id,
          orderId: order.id,
          base: cart.total - cart.fee - (cart.taxIncluded ? 0 : cart.tax),
          earned: cart.points.earned,
          used: cart.points.used,
          discount: cart.points.discount,
          by: cashier.name,
        })
      : []),
    orderRowStatement(order.id, {
      method: 'walkin',
      branch,
      distance_km: null,
      lat: null,
      lng: null,
    }),
    ...(rxUse ? rxUse.statements(order.id) : []),
    ...cart.lines.flatMap((line) =>
      failIf(
        'EXISTS (SELECT 1 FROM branch_stock WHERE branch_id = ? AND variant_id = ? AND stock < ?)',
        [branch.id, line.variant_id, line.qty],
      ),
    ), // another till may have sold it a moment ago
    ...branchStockStatements(branch.id, cart.lines, 1, {
      kind: 'sale',
      ref: { type: 'order', id: order.id },
      by: { id: cashier.id, name: cashier.name },
    }),
    ...batches,
    [
      `INSERT INTO pos_sales (order_id, client_id, branch_id, cashier_id, cashier_name, shift_id, manual_discount, tendered, change_due, approved_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        order.id,
        clientId,
        branch.id,
        cashier.id,
        cashier.name,
        shift.id,
        cart.manual,
        pay.tendered,
        pay.change,
        cart.approvedBy,
        now,
      ],
    ],
    ...pay.applied.map((item) => [
      'INSERT INTO pos_payments (id, order_id, method, amount, reference) VALUES (?, ?, ?, ?, ?)',
      [newId(), order.id, item.method, item.amount, item.reference],
    ]),
  ];
  try {
    await db.batch(statements);
  } catch (error) {
    const again = await db.first('SELECT order_id FROM pos_sales WHERE client_id = ?', [clientId]);
    if (again) return { duplicate: true, receipt: await receipt(db, again.order_id) };
    await priceCart(db, cashier, body, { pin: false }).catch((failure) => {
      if (failure instanceof HttpError && failure.details?.code === 'short_stock') throw failure;
    }); // says which item ran out
    throw error;
  }
  return { duplicate: false, receipt: await receipt(db, order.id) };
}
