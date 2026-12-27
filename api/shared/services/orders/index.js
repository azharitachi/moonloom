// Placing an order (prices, stock, payment, emails) and changing its status or tracking.
import * as jazzcash from '../jazzcash/index.js';
import { newId, nowIso, uniqueOrderNumber } from '../../lib/ids.js';
import { hashPassword } from '../../lib/password.js';
import { badRequest, conflict, HttpError, notFound } from '../../lib/http.js';
import * as orders from '../../repos/orderRepo.js';
import * as settingsRepo from '../../repos/settingsRepo.js';
import * as users from '../../repos/userRepo.js';
import * as accountRepo from '../../repos/accountRepo.js';
import { publicUser, tokenFor } from '../accounts/auth.js';
import { parseCheckout } from './input.js';
import * as discountRepo from '../../repos/discountRepo.js';
import { quoteLines } from '../discounts/index.js';
import { priceLines, shippingFor } from './pricing.js';
import * as tax from '../tax/index.js';
import { parseTracking } from './tracking.js';
import * as fulfilment from '../fulfilment/index.js';
import * as slots from '../slots/index.js';
import * as ledger from '../stock/ledger.js';
import * as rx from '../rx/index.js';
import * as loyalty from '../loyalty/index.js';
import { assertPaidToShip } from './payment.js';
import { failIf } from '../../db/guard.js';

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
];

// Guest checkout, checkout while logged in, or checkout + create account.
export async function placeOrder(db, env, body, currentUser, ip = '') {
  await ledger.sweepIfActive(db);
  const input = parseCheckout(body);
  const { items: base } = await priceLines(db, input.items);
  // Promotions are priced here on the server; the browser only ever sends variant ids and quantities.
  const currentQuoteLines = await quoteLines(db, base, input.couponCode);
  if (currentQuoteLines.code && !currentQuoteLines.code.ok)
    throw badRequest(currentQuoteLines.code.message || 'That code cannot be used');
  const items = currentQuoteLines.lines;
  const { subtotal } = currentQuoteLines;
  if (input.paymentMethod === 'jazzcash') await jazzcash.assertReady(db); // only while the store's JazzCash account is switched on
  const settings = await settingsRepo.getAll(db);
  // Branch stores: delivery or pickup, and which branch handles it. Online-only stores skip all of this.
  const mode = await fulfilment.getMode(db);
  const decision = mode.enabled
    ? await fulfilment.resolve(db, input.fulfilment, input.items)
    : null;
  const slot = await slots.choose(db, input.slot); // the delivery or pickup time the shopper picked (stores with time slots)
  const baseShipping = shippingFor(subtotal - currentQuoteLines.discount, settings);
  const shipping = decision
    ? fulfilment.feeFor(decision, subtotal - currentQuoteLines.discount, settings, baseShipping)
    : baseShipping;

  const rxPlan = await rx.planForOrder(db, base, body.prescriptions, currentUser); // pharmacy: prescription-only items need one
  const extra = [];
  let userId = currentUser?.id || null;
  let newUser = null;

  if (!userId && input.createAccount) {
    if (await users.findByEmail(db, input.customer.email)) {
      throw conflict(
        'An account with this email already exists. Please log in, or untick "create account".',
      );
    }
    const { id, statement } = users.insertStatement({
      ...input.customer,
      passwordHash: await hashPassword(input.password),
    });
    userId = id;
    newUser = { id, ...input.customer, role: 'customer' };
    extra.push(statement);
    // the delivery address of a new account becomes its first (default) saved address
    extra.push(
      accountRepo.addressInsertStatement(
        id,
        {
          label: 'Home',
          name: input.customer.name,
          phone: input.customer.phone,
          ...input.shipping,
        },
        true,
      ),
    );
  }

  // Loyalty points: earned on what is paid for goods, and can pay part of it. Only for customers with an account.
  const cfg = await loyalty.getConfig(db);
  const member =
    cfg.enabled && userId
      ? await loyalty.memberForUser(
          db,
          { id: userId, name: input.customer.name, phone: input.customer.phone },
          { phone: input.customer.phone },
          cfg,
        )
      : null;
  if (Number(body.points) > 0 && !member) throw badRequest('Log in to use your points');
  const redeem = loyalty.priceRedeem(
    cfg,
    member,
    body.points,
    subtotal - currentQuoteLines.discount,
  );
  const earned = member
    ? loyalty.earnFor(cfg, subtotal - currentQuoteLines.discount - redeem.discount)
    : 0;
  const pointsNote = redeem.discount ? [{ name: 'Loyalty points', amount: redeem.discount }] : [];

  // Sales tax: worked out here on the server, from the store's setting (the browser never sends it).
  const taxCfg = await tax.getConfig(db);
  const taxed = tax.assess(taxCfg, items, {
    discount: currentQuoteLines.discount + redeem.discount,
    shipping,
  });
  const order = {
    id: newId(),
    order_number: await uniqueOrderNumber(db),
    user_id: userId,
    customer_name: input.customer.name,
    email: input.customer.email,
    phone: input.customer.phone,
    address: input.shipping.address,
    city: input.shipping.city,
    notes: input.shipping.notes || null,
    payment_method: input.paymentMethod,
    subtotal,
    shipping,
    total: subtotal - currentQuoteLines.discount - redeem.discount + shipping + taxed.added,
    tax: taxed.tax,
    tax_note: taxed.note,
    tax_included: taxed.included,
    discount: currentQuoteLines.discount + redeem.discount,
    coupon_code: currentQuoteLines.code?.ok ? currentQuoteLines.code.code : null,
    discount_note:
      currentQuoteLines.applied.length || pointsNote.length
        ? JSON.stringify([
            ...currentQuoteLines.applied.map((item) => ({ name: item.name, amount: item.amount })),
            ...pointsNote,
          ])
        : null,
    ip: ip || null,
    created_at: nowIso(),
  };

  const batches = decision
    ? await ledger.allocateForOrder(db, decision.branch.id, order.id, items)
    : []; // expiry products: the batch that expires first
  // Another shopper may have taken the last one since the stock was read above: the checks below run inside the batch, so only
  // one of two buyers of the last item gets it and the other's whole order is rolled back.
  const stockChecks = items.flatMap((item) =>
    decision
      ? failIf(
          'EXISTS (SELECT 1 FROM branch_stock WHERE branch_id = ? AND variant_id = ? AND stock < ?)',
          [decision.branch.id, item.variant_id, item.qty],
        )
      : failIf('EXISTS (SELECT 1 FROM product_variants WHERE id = ? AND stock < ?)', [
          item.variant_id,
          item.qty,
        ]),
  );
  // User (if any), order, items and stock changes are saved together or not at all.
  const statements = () => [
    ...extra,
    ...stockChecks,
    ...slots.guardStatements(slot),
    ...orders.insertStatements(order, taxed.lines),
    ...(slot ? [slots.rowStatement(order.id, slot)] : []),
    ...discountRepo.usedStatements(currentQuoteLines.usedIds),
    ...(member
      ? loyalty.saleStatements({
          memberId: member.id,
          orderId: order.id,
          base: subtotal - currentQuoteLines.discount - redeem.discount,
          earned,
          used: redeem.points,
          discount: redeem.discount,
        })
      : []),
    ...rxPlan.statements(order.id),
    ...(decision
      ? [
          fulfilment.orderRowStatement(order.id, decision),
          ...fulfilment.branchStockStatements(decision.branch.id, items, 1, {
            kind: 'sale',
            ref: { type: 'order', id: order.id },
          }),
          ...batches,
        ]
      : []),
  ];
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.batch(statements());
      break;
    } catch (error) {
      // two orders at the same moment can draw the same order number (it is checked before, but not atomically): draw again
      if (attempt < 4 && /order_number/i.test(String(error?.message))) {
        order.order_number = await uniqueOrderNumber(db);
        continue;
      }
      await priceLines(db, input.items); // says which item ran out ("Only 2 left of ...")
      if (slot) await slots.choose(db, input.slot); // says when the slot was taken by someone else meanwhile
      throw error;
    }
  }

  if (currentUser?.id && input.saveAddress)
    await accountRepo
      .rememberAddress(db, currentUser.id, {
        name: input.customer.name,
        phone: input.customer.phone,
        ...input.shipping,
      })
      .catch(() => {});

  return {
    order: (({ ip: _ip, ...object }) => ({
      ...object,
      status: 'pending',
      ...(member ? { loyalty: { earned, used: redeem.points, discount: redeem.discount } } : {}),
      ...(rxPlan.required ? { rx: { status: rxPlan.status } } : {}),
      ...(slot ? { slot: { day: slot.day, starts_at: slot.start, ends_at: slot.end } } : {}),
      ...(decision
        ? {
            fulfilment: {
              method: decision.method,
              branch_id: decision.branch.id,
              branch_name: decision.branch.name,
              branch_phone: decision.branch.phone || null,
              branch_address: decision.branch.address,
            },
          }
        : {}),
    }))(order),
    ...(decision && { branch: decision.branch }),
    ...(newUser && { user: publicUser(newUser), token: await tokenFor(env, newUser) }),
  };
}

// `tracking` (optional) is saved together with the status change, so "shipped" and its tracking never get out of step.
export async function changeStatus(db, id, status, tracking) {
  if (!ORDER_STATUSES.includes(status)) throw badRequest('Unknown status');
  if (status === 'returned')
    throw badRequest('Use "Mark as returned" on the order, so the items and refund are recorded');
  const order = await orders.findById(db, id);
  if (!order) throw notFound('Order not found');
  if (order.status === 'returned')
    throw badRequest('This order was returned. Its status can no longer be changed.');
  if (order.fulfilment?.method === 'walkin')
    throw badRequest('This is a counter sale. Reverse it with a refund at the till.');
  if (order.status === status) return order;
  // an appointment's order follows the appointment: it is cancelled, completed or marked as a no-show under Appointments
  if (await db.first('SELECT 1 AS x FROM appointments WHERE order_id = ?', [id]).catch(() => null))
    throw badRequest(
      'This is an appointment. Change it under Appointments, so its time is kept in step.',
    );
  // pharmacy: nothing moves until the pharmacist has approved the prescription (cancelling is always allowed)
  if (
    order.rx &&
    order.rx.status !== 'approved' &&
    ['confirmed', 'shipped', 'delivered'].includes(status)
  ) {
    throw new HttpError(
      409,
      order.rx.status === 'rejected'
        ? 'The prescription was rejected. Wait for the customer to send a new one, or cancel the order.'
        : 'Waiting for the pharmacist to approve the prescription.',
      { code: 'rx_pending' },
    );
  }

  if (status === 'shipped') await assertPaidToShip(db, order);
  const text = status === 'shipped' ? parseTracking(tracking) : null;
  const statements = [
    ['UPDATE orders SET status = ? WHERE id = ?', [status, id]],
    orders.eventStatement(id, status, nowIso()),
  ];
  if (text) statements.push(orders.saveTrackingStatement(id, text, nowIso()));
  // Cancelling returns the stock; un-cancelling takes it out again.
  if (status === 'cancelled' && order.status !== 'cancelled') {
    statements.push(...(await loyalty.undoStatements(db, id, 1)));
    const bid = order.fulfilment?.branch_id;
    statements.push(
      ...orders.restockStatements(order.items),
      ...fulfilment.branchStockStatements(bid, order.items, -1, {
        kind: 'return',
        ref: { type: 'order', id },
        note: 'Order cancelled',
      }),
    );
    if (bid) statements.push(...(await ledger.restoreForOrder(db, bid, id, order.items)));
  } else if (order.status === 'cancelled' && status !== 'cancelled') {
    statements.push(...(await loyalty.redoStatements(db, id)));
    const bid = order.fulfilment?.branch_id;
    statements.push(
      ...orders.restockStatements(order.items.map((item) => ({ ...item, qty: -item.qty }))),
      ...fulfilment.branchStockStatements(bid, order.items, 1, {
        kind: 'sale',
        ref: { type: 'order', id },
        note: 'Order re-opened',
      }),
    );
    if (bid) statements.push(...(await ledger.allocateForOrder(db, bid, id, order.items)));
  }
  await db.batch(statements);
  return orders.findById(db, id);
}

// Add, change or remove the tracking of an order that is already on its way (or delivered).
export async function setTracking(db, id, input) {
  const order = await orders.findById(db, id);
  if (!order) throw notFound('Order not found');
  if (!['shipped', 'delivered'].includes(order.status))
    throw badRequest('Mark the order as shipped first, then add its tracking');
  const tracking = parseTracking(input);
  const [sql, params] = tracking
    ? orders.saveTrackingStatement(id, tracking, nowIso())
    : orders.clearTrackingStatement(id);
  await db.run(sql, params);
  return orders.findById(db, id);
}
