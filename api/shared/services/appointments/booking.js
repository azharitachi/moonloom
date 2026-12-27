// Booking, changing, cancelling and marking appointments. An appointment is an ordinary order (so payment, tax, invoices and
// reports work as they always did) with an appointment attached that holds the provider's time.
import { newId, nowIso, uniqueOrderNumber } from '../../lib/ids.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/http.js';
import * as validate from '../../lib/validate.js';
import * as orders from '../../repos/orderRepo.js';
import * as jazzcash from '../jazzcash/index.js';
import * as tax from '../tax/index.js';
import { assertFree, offer, freeTimes } from './availability.js';
import {
  cellsOf,
  daysBetween,
  instantOf,
  isDay,
  localNow,
  toMinutes,
  toTime,
  TIME,
} from './time.js';

const PAYMENT_METHODS = ['cod', 'bank_transfer', 'jazzcash'];
export const STATUSES = ['booked', 'completed', 'no_show', 'cancelled'];
const ORDER_STATUS = {
  booked: 'pending',
  completed: 'delivered',
  no_show: 'cancelled',
  cancelled: 'cancelled',
};

const cellStatement = (providerId, day, cell, appointmentId) => [
  'INSERT INTO appointment_cells (provider_id, day, cell, appointment_id) VALUES (?, ?, ?, ?)',
  [providerId, day, cell, appointmentId],
];
const percentOf = (price, percent) => Math.round((price * percent) / 100);

// Moves the order's own status along with the appointment (a completed visit is a delivered order, a cancelled one a cancelled order).
const orderStatements = (orderId, status, at) => [
  ['UPDATE orders SET status = ? WHERE id = ?', [ORDER_STATUS[status], orderId]],
  orders.eventStatement(orderId, ORDER_STATUS[status], at),
];

function checkDayAndTime(config, day, start, now) {
  if (!isDay(day) || !TIME.test(String(start)) || toMinutes(String(start)) % 5)
    throw badRequest('Pick a day and a time');
  const today = localNow(config.timezone, now).day;
  if (day < today) throw badRequest('That day has passed');
  if (daysBetween(today, day) >= config.daysAhead)
    throw badRequest(`You can book up to ${config.daysAhead} days ahead`);
}

// ---- booking -----------------------------------------------------------------------------------------------------------------
// body: { productId, providerId, day, start, customer: { name, email, phone }, paymentMethod, note }
// store = true when the store books for a walk-in or phone call: no notice period, email is optional, and the customer pays at the store.
export async function book(
  db,
  config,
  body,
  { user = null, ip = '', store = false, now = new Date() } = {},
) {
  const productId = validate.text(body.productId, 'Service', { max: 64 });
  const providerId = validate.text(body.providerId, config.providerWord, { max: 64 });
  const day = String(body.day || '');
  const start = String(body.start || '');
  checkDayAndTime(config, day, start, now);
  const customer = {
    name: validate.text(body.customer?.name, 'Name', { max: 100 }),
    email: store && !body.customer?.email ? '' : validate.email(body.customer?.email),
    phone: validate.phone(body.customer?.phone),
  };
  const note = validate.text(body.note, 'Note', { max: 300, required: false });
  const paymentMethod = store ? 'cod' : body.paymentMethod;
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw badRequest('Choose how you will pay');
  if (paymentMethod === 'jazzcash') await jazzcash.assertReady(db);

  const found = await offer(db, providerId, productId);
  if (!found)
    throw conflict(`That service is not offered by this ${config.providerWord.toLowerCase()}`);
  await assertFree(db, config, found, day, start, { lead: !store, now });
  const variant = await db.first(
    'SELECT id, size, color FROM product_variants WHERE product_id = ? ORDER BY id LIMIT 1',
    [productId],
  );
  if (!variant) throw badRequest('This service is not set up yet');

  const taxed = tax.assess(await tax.getConfig(db), [
    {
      product_id: productId,
      variant_id: variant.id,
      name: found.serviceName,
      size: variant.size,
      color: variant.color,
      extra: {},
      price: found.price,
      qty: 1,
      tax_rate: found.taxRate,
    },
  ]);
  const end = toTime(toMinutes(start) + found.minutes);
  const createdAt = nowIso();
  const order = {
    id: newId(),
    order_number: await uniqueOrderNumber(db),
    user_id: user?.id || null,
    customer_name: customer.name,
    email: customer.email,
    phone: customer.phone,
    address: 'Appointment at the store',
    city: '-',
    notes: note || null,
    payment_method: paymentMethod,
    subtotal: found.price,
    shipping: 0,
    total: found.price + taxed.added,
    tax: taxed.tax,
    tax_note: taxed.note,
    tax_included: taxed.included,
    discount: 0,
    ip: ip || null,
    created_at: createdAt,
  };
  const appointment = {
    id: newId(),
    order_id: order.id,
    provider_id: providerId,
    product_id: productId,
    service_name: found.serviceName,
    provider_name: found.providerName,
    day,
    start_time: start,
    end_time: end,
    duration_minutes: found.minutes,
    price: found.price,
    status: 'booked',
    note: note || null,
    source: store ? 'store' : 'online',
    created_at: createdAt,
  };
  const statements = () => [
    // a service has no stock to count, so the order's stock change is left out
    ...orders
      .insertStatements(order, taxed.lines)
      .filter(([sql]) => !sql.startsWith('UPDATE product_variants SET stock')),
    [
      `INSERT INTO appointments (id, order_id, provider_id, product_id, service_name, provider_name, day, start_time, end_time,
         duration_minutes, price, status, note, source, status_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        appointment.id,
        order.id,
        providerId,
        productId,
        appointment.service_name,
        appointment.provider_name,
        day,
        start,
        end,
        found.minutes,
        found.price,
        'booked',
        appointment.note,
        appointment.source,
        createdAt,
        createdAt,
      ],
    ],
    // the key of this table is what stops two people booking the same minutes: the second whole booking fails
    ...cellsOf(toMinutes(start), found.minutes).map((cell) =>
      cellStatement(providerId, day, cell, appointment.id),
    ),
    orders.eventStatement(order.id, 'pending', createdAt),
  ];
  for (let attempt = 1; ; attempt += 1) {
    try {
      await db.batch(statements());
      break;
    } catch (error) {
      const message = String(error?.message);
      if (attempt < 4 && /order_number/i.test(message)) {
        order.order_number = await uniqueOrderNumber(db);
        continue;
      }
      if (/appointment_cells/i.test(message))
        throw conflict('That time was just taken. Please pick another.');
      throw error;
    }
  }
  return { order, appointment };
}

// ---- how an appointment looks to its customer and to the store ---------------------------------------------------------------------
const startMs = (row, config) => instantOf(row.day, row.start_time, config.timezone);

// What the shopper's pages and emails need. `now` decides whether it can still be cancelled or changed.
export function shape(row, config, now = new Date()) {
  const start = startMs(row, config);
  const open = row.status === 'booked' && now.getTime() < start;
  const free = open && now.getTime() <= start - config.cancelHours * 3_600_000;
  return {
    id: row.id,
    number: row.order_number,
    productId: row.product_id,
    service: row.service_name,
    providerId: row.provider_id,
    provider: row.provider_name,
    day: row.day,
    start: row.start_time,
    end: row.end_time,
    duration: Number(row.duration_minutes),
    price: Number(row.price),
    total: row.total === undefined ? Number(row.price) : Number(row.total),
    status: row.status,
    paymentMethod: row.payment_method,
    note: row.note || '',
    source: row.source,
    fee: Number(row.fee) || 0,
    cancelledBy: row.cancelled_by || null,
    cancelReason: row.cancel_reason || '',
    canCancel: open,
    canChange: free, // changing a time is free only before the cancellation deadline
    freeCancel: free,
    cancelHours: config.cancelHours,
    lateFeePercent: config.lateFeePercent,
    createdAt: row.created_at,
  };
}

const SELECT = `SELECT a.*, o.order_number, o.payment_method, o.total, o.customer_name, o.phone, o.email, o.user_id, o.id AS order_row_id
  FROM appointments a JOIN orders o ON o.id = a.order_id`;

export const findById = async (db, id) => db.first(`${SELECT} WHERE a.id = ?`, [id]);
export const findByOrder = async (db, orderId) =>
  db.first(`${SELECT} WHERE a.order_id = ?`, [orderId]);

export async function mine(db, config, userId, now = new Date()) {
  const rows = await db.all(
    `${SELECT} WHERE o.user_id = ? ORDER BY a.day DESC, a.start_time DESC LIMIT 100`,
    [userId],
  );
  return rows.map((row) => shape(row, config, now));
}

// ---- cancelling -------------------------------------------------------------------------------------------------------------------
async function cancel(db, config, row, { by, reason = '', now = new Date() }) {
  if (row.status !== 'booked') throw badRequest('This appointment is already closed');
  const start = startMs(row, config);
  let fee = 0;
  if (by === 'customer') {
    if (now.getTime() >= start) throw badRequest('This appointment has already started');
    if (now.getTime() > start - config.cancelHours * 3_600_000)
      fee = percentOf(Number(row.price), config.lateFeePercent);
  }
  const at = nowIso();
  await db.batch([
    [
      `UPDATE appointments SET status = 'cancelled', cancelled_by = ?, cancel_reason = ?, cancelled_at = ?, fee = ?, status_at = ?
       WHERE id = ? AND status = 'booked'`,
      [by, String(reason).trim().slice(0, 200) || null, at, fee, at, row.id],
    ],
    ['DELETE FROM appointment_cells WHERE appointment_id = ?', [row.id]],
    ...orderStatements(row.order_id, 'cancelled', at),
  ]);
  return { fee };
}
export const cancelByCustomer = (db, config, row, reason, now) =>
  cancel(db, config, row, { by: 'customer', reason, now });
export const cancelByStore = (db, config, row, reason) =>
  cancel(db, config, row, { by: 'store', reason });

// ---- changing the time --------------------------------------------------------------------------------------------------------------
// Same service and same provider, a new time. The old time is released and the new one taken in one step, so a failure keeps the old one.
export async function reschedule(db, config, row, body, { store = false, now = new Date() } = {}) {
  if (row.status !== 'booked') throw badRequest('Only a booked appointment can be moved');
  const start = startMs(row, config);
  if (!store) {
    if (now.getTime() >= start) throw badRequest('This appointment has already started');
    if (now.getTime() > start - config.cancelHours * 3_600_000)
      throw forbidden(
        `Times can be changed up to ${config.cancelHours} hours before. Please contact the store to change this one.`,
      );
  }
  const day = String(body.day || '');
  const time = String(body.start || '');
  checkDayAndTime(config, day, time, now);
  const found = await offer(db, row.provider_id, row.product_id, { existing: true });
  if (!found) throw conflict('This can no longer be booked. Please contact the store.');
  const minutes = Number(row.duration_minutes);
  const [slots] = await freeTimes(db, config, {
    providerId: row.provider_id,
    minutes,
    from: day,
    to: day,
    ignore: row.id,
    lead: !store,
    now,
  });
  if (!slots.slots.some((item) => item.start === time))
    throw conflict('That time is no longer free. Please pick another.');
  const at = nowIso();
  try {
    await db.batch([
      ['DELETE FROM appointment_cells WHERE appointment_id = ?', [row.id]],
      ...cellsOf(toMinutes(time), minutes).map((cell) =>
        cellStatement(row.provider_id, day, cell, row.id),
      ),
      [
        'UPDATE appointments SET day = ?, start_time = ?, end_time = ?, reminder_sent_at = NULL, status_at = ? WHERE id = ?',
        [day, time, toTime(toMinutes(time) + minutes), at, row.id],
      ],
    ]);
  } catch (error) {
    if (/appointment_cells/i.test(String(error?.message)))
      throw conflict('That time was just taken. Please pick another.');
    throw error;
  }
}

// ---- who came ---------------------------------------------------------------------------------------------------------------------
// completed = the customer visited; no_show = they did not come; booked = undo a mistake.
export async function mark(db, config, row, status) {
  if (!['completed', 'no_show', 'booked'].includes(status)) throw badRequest('Unknown status');
  if (row.status === 'cancelled') throw badRequest('A cancelled appointment cannot be changed');
  if (row.status === status) return { fee: Number(row.fee) || 0 };
  const fee = status === 'no_show' ? percentOf(Number(row.price), config.noShowFeePercent) : 0;
  const at = nowIso();
  await db.batch([
    [
      'UPDATE appointments SET status = ?, fee = ?, status_at = ? WHERE id = ?',
      [status, fee, at, row.id],
    ],
    ...orderStatements(row.order_id, status, at),
  ]);
  return { fee };
}

export const requireOne = async (db, id) => {
  const row = await findById(db, id);
  if (!row) throw notFound('Appointment not found');
  return row;
};
