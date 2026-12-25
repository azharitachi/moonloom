// Database access for orders: reading with items and tracking, saving, status changes, putting stock back.
import { forOrders } from '../services/rx/index.js';
import { forOrders as paymentsFor } from '../services/orders/payment.js';
import { COURIERS, LABEL as SHIP_LABEL } from '../services/courier/rules.js';
import { newId } from '../lib/ids.js';

import { extraJson, withExtra } from '../lib/options.js';

const itemsFor = (db, orderId) =>
  db
    .all(
      'SELECT id, order_id, product_id, variant_id, name, size, color, extra, price, original_price, qty, tax_rate FROM order_items WHERE order_id = ?',
      [orderId],
    )
    .then((rows) => rows.map(withExtra)); // never the cost price

const inList = (length) => Array(length).fill('?').join(',');
const parseItems = (result) => {
  try {
    return JSON.parse(result.items);
  } catch {
    return [];
  }
};

// Tracking, returns and the delivery date for a whole page of orders, in three queries.
async function attachExtras(db, list) {
  if (!list.length) return list;
  const ids = list.map((item) => item.id);
  const currentInList = inList(ids.length);
  // Everything that only needs the order ids is asked at the same time; media and shipment events need the results, so they come second.
  const [rxBy, track, returns, delivered, fulfil, pay, ships, slots] = await Promise.all([
    forOrders(db, ids),
    db.all(
      `SELECT order_id, carrier, tracking_number, tracking_url, shipped_at, updated_at FROM order_tracking WHERE order_id IN (${currentInList})`,
      ids,
    ),
    db.all(
      `SELECT * FROM order_returns WHERE order_id IN (${currentInList}) ORDER BY created_at`,
      ids,
    ),
    db.all(
      `SELECT order_id, MAX(at) AS at FROM order_events WHERE status = 'delivered' AND order_id IN (${currentInList}) GROUP BY order_id`,
      ids,
    ),
    db
      .all(
        `SELECT order_id, method, branch_id, branch_name, branch_phone, branch_address, distance_km, lat, lng FROM order_fulfilment WHERE order_id IN (${currentInList})`,
        ids,
      )
      .catch(() => []), // table missing = branches never used
    paymentsFor(db, list),
    db
      .all(
        `SELECT * FROM order_shipments WHERE order_id IN (${currentInList}) ORDER BY booked_at`,
        ids,
      )
      .catch(() => []),
    db
      .all(
        `SELECT order_id, day, starts_at, ends_at FROM order_slots WHERE order_id IN (${currentInList})`,
        ids,
      )
      .catch(() => []), // table missing = time slots never used
  ]);
  const [media, shipEv] = await Promise.all([
    returns.length
      ? db.all(
          `SELECT return_id, url, kind FROM order_return_media WHERE return_id IN (${inList(returns.length)}) ORDER BY created_at`,
          returns.map((currentReturn) => currentReturn.id),
        )
      : [],
    ships.length
      ? db.all(
          `SELECT shipment_id, status, raw_status, at FROM order_shipment_events WHERE shipment_id IN (${inList(ships.length)}) ORDER BY at`,
          ships.map((ship) => ship.id),
        )
      : [],
  ]);
  const slotBy = new Map(slots.map(({ order_id, ...item }) => [order_id, item]));
  const fBy = new Map(fulfil.map(({ order_id, ...item }) => [order_id, item]));
  const tBy = new Map(track.map(({ order_id, ...text }) => [order_id, text]));
  const dBy = new Map(delivered.map((item) => [item.order_id, item.at]));
  for (const item of list) {
    item.tracking = tBy.get(item.id) || null;
    item.returns = returns
      .filter((currentReturn) => currentReturn.order_id === item.id)
      .map((currentReturn) => ({
        ...currentReturn,
        media: media
          .filter((entry) => entry.return_id === currentReturn.id)
          .map(({ url, kind }) => ({ url, kind })),
        items: parseItems(currentReturn),
        restocked: !!currentReturn.restocked,
        by_seller: !!currentReturn.by_seller,
      }));
    item.delivered_at = dBy.get(item.id) || null;
    item.payment = pay.get(item.id); // { status: paid | cod | unpaid | proof_sent | proof_rejected, proofs, … }
    item.shipments = ships
      .filter((ship) => ship.order_id === item.id)
      .map((ship) => ({
        ...ship,
        courier_name: COURIERS[ship.courier]?.name || ship.courier,
        status_label: SHIP_LABEL[ship.status] || ship.status,
        events: shipEv
          .filter((entry) => entry.shipment_id === ship.id)
          .map(({ shipment_id, ...error }) => error),
      }));
    item.rx = rxBy.get(item.id) || null; // pharmacy: { status, prescriptions } for orders with prescription-only items
    item.slot = slotBy.get(item.id) || null; // { day, starts_at, ends_at } when the shopper chose a time slot
    item.fulfilment = fBy.get(item.id) || null; // { method: 'delivery' | 'pickup', branch_name, … } once branches are used
  }
  return list;
}
const attachTracking = attachExtras;

async function withItems(db, order) {
  if (order) {
    order.items = await itemsFor(db, order.id);
    await attachExtras(db, [order]);
  }
  return order;
}

// Saves (or replaces) an order's tracking. Safe to run twice; works on both SQLite and Postgres.
export const saveTrackingStatement = (orderId, text, now) => [
  `INSERT INTO order_tracking (order_id, carrier, tracking_number, tracking_url, shipped_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
   ON CONFLICT (order_id) DO UPDATE SET carrier = excluded.carrier, tracking_number = excluded.tracking_number, tracking_url = excluded.tracking_url, updated_at = excluded.updated_at`,
  [orderId, text.carrier, text.tracking_number, text.tracking_url, now, now],
];
export const clearTrackingStatement = (orderId) => [
  'DELETE FROM order_tracking WHERE order_id = ?',
  [orderId],
];

export const findById = async (db, id) =>
  withItems(db, await db.first('SELECT * FROM orders WHERE id = ?', [id]));

export async function listForUser(db, userId) {
  const orders = await db.all(
    'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
    [userId],
  );
  if (!orders.length) return orders;
  const ids = orders.map((order) => order.id);
  const [, rows] = await Promise.all([
    attachTracking(db, orders),
    db.all(
      `SELECT id, order_id, product_id, variant_id, name, size, color, extra, price, original_price, qty, tax_rate FROM order_items WHERE order_id IN (${inList(ids.length)})`,
      ids,
    ),
  ]);
  for (const order of orders)
    order.items = rows.filter((row) => row.order_id === order.id).map(withExtra); // one query for every order's items, never the cost price
  return orders;
}

export async function listAll(
  db,
  { status, page = 1, limit = 20, branchId, noWalkin = false } = {},
) {
  const conds = [];
  const params = [];
  if (status) {
    conds.push('status = ?');
    params.push(status);
  }
  if (branchId) {
    conds.push('id IN (SELECT order_id FROM order_fulfilment WHERE branch_id = ?)');
    params.push(branchId);
  }
  if (noWalkin)
    conds.push("id NOT IN (SELECT order_id FROM order_fulfilment WHERE method = 'walkin')");
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const [items, total] = await Promise.all([
    db.all(`SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [
      ...params,
      limit,
      (page - 1) * limit,
    ]),
    db.first(`SELECT CAST(COUNT(*) AS INTEGER) AS n FROM orders ${where}`, params),
  ]);
  await attachTracking(db, items);
  return { items, total: total.n, page, limit };
}

// Statements that write one order + its items + stock decrements.
export function insertStatements(order, items) {
  const orderStmt = [
    `INSERT INTO orders (id, order_number, user_id, customer_name, email, phone, address, city, notes,
       payment_method, subtotal, shipping, total, status, ip, discount, coupon_code, discount_note, created_at, tax, tax_note, tax_included)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      order.id,
      order.order_number,
      order.user_id,
      order.customer_name,
      order.email,
      order.phone,
      order.address,
      order.city,
      order.notes,
      order.payment_method,
      order.subtotal,
      order.shipping,
      order.total,
      'pending',
      order.ip || null,
      order.discount || 0,
      order.coupon_code || null,
      order.discount_note || null,
      order.created_at,
      order.tax || 0,
      order.tax_note || null,
      order.tax_included === false ? 0 : 1,
    ],
  ];
  const itemStmts = items.map((item) => [
    `INSERT INTO order_items (id, order_id, product_id, variant_id, name, size, color, extra, price, original_price, cost_price, qty, tax_rate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      order.id,
      item.product_id,
      item.variant_id,
      item.name,
      item.size,
      item.color,
      extraJson(item.extra),
      item.price,
      item.original_price != null && item.original_price !== item.price
        ? item.original_price
        : null,
      item.cost_price ?? null,
      item.qty,
      item.tax_rate ?? null,
    ],
  ]);
  const stockStmts = items.map((item) => [
    'UPDATE product_variants SET stock = stock - ? WHERE id = ?',
    [item.qty, item.variant_id],
  ]);
  return [orderStmt, ...itemStmts, ...stockStmts];
}

export const setStatus = (db, id, status) =>
  db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);

export const restockStatements = (items) =>
  items.map((item) => [
    'UPDATE product_variants SET stock = stock + ? WHERE id = ?',
    [item.qty, item.variant_id],
  ]);

export const countRecentByIp = async (db, ip, sinceIso) =>
  (
    await db.first(
      'SELECT CAST(COUNT(*) AS INTEGER) AS n FROM orders WHERE ip = ? AND created_at > ?',
      [ip, sinceIso],
    )
  ).n;

export const eventStatement = (orderId, status, at) => [
  'INSERT INTO order_events (id, order_id, status, at) VALUES (?, ?, ?, ?)',
  [newId(), orderId, status, at],
];
