// Order history from another shop. Orders go in as ordinary orders with no login attached (like any guest order), so:
//   * stock is not touched (these happened already), and no emails are sent;
//   * when a customer later signs up here with the same email and phone, their old orders appear in "My orders";
//   * reports, "track my order" and returns work on them like on any other order.
// Importing twice is safe: an order number that is already here is skipped.
import { newId } from '../../../shared/lib/ids.js';
import { markPaidStatement } from '../../../shared/services/orders/payment.js';
import { sizeAndColor } from './products.js';

const PREFIX = 'SH';

export function phoneOf(raw) {
  const text = String(raw || '').replace(/\D/g, '');
  if (!text) return '';
  if (text.startsWith('92') && text.length === 12) return `0${text.slice(2)}`;
  if (text.length === 10 && text.startsWith('3')) return `0${text}`;
  return text.slice(0, 15);
}

export async function importOrders(db, orders, { dry }) {
  const warnings = [];
  const numbers = orders.map((order) => `${PREFIX}${order.number}`);
  const have = new Set();
  for (let index = 0; index < numbers.length; index += 40) {
    const part = numbers.slice(index, index + 40);
    const found = await db.all(
      `SELECT order_number FROM orders WHERE order_number IN (${part.map(() => '?').join(',')})`,
      part,
    );
    for (const item of found) have.add(item.order_number);
  }
  const skus = [
    ...new Set(orders.flatMap((order) => order.items.map((item) => item.sku)).filter(Boolean)),
  ];
  const bySku = new Map();
  for (let index = 0; index < skus.length; index += 40) {
    const part = skus.slice(index, index + 40);
    const found = await db.all(
      `SELECT id, product_id, sku FROM product_variants WHERE sku IN (${part.map(() => '?').join(',')})`,
      part,
    );
    for (const item of found) bySku.set(item.sku, item);
  }
  let unmatched = 0;
  const stmts = [];
  let added = 0;
  let skipped = 0;
  for (const order of orders) {
    const number = `${PREFIX}${order.number}`;
    if (have.has(number)) {
      skipped++;
      continue;
    }
    if (!order.items.length) {
      warnings.push({
        sheet: 'Orders',
        message: `Order ${order.number} has no items and was skipped.`,
      });
      continue;
    }
    const id = newId();
    const at = order.created_at || new Date().toISOString();
    stmts.push([
      `INSERT INTO orders (id, order_number, user_id, customer_name, email, phone, address, city, notes, payment_method,
         subtotal, shipping, total, status, ip, discount, coupon_code, discount_note, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)`,
      [
        id,
        number,
        (order.name || 'Customer').slice(0, 120),
        order.email || '',
        phoneOf(order.phone),
        (order.address || '').slice(0, 300),
        (order.city || '').slice(0, 80),
        order.note
          ? `Imported from ${order.source || 'another shop'}. ${order.note}`.slice(0, 500)
          : null,
        order.payment_method,
        order.subtotal,
        order.shipping,
        order.total,
        order.status,
        order.discount,
        order.coupon || null,
        at,
      ],
    ]);
    for (const item of order.items) {
      const hit = (item.sku && bySku.get(item.sku)) || null;
      if (!hit) unmatched++;
      const { size, color } = sizeAndColor(item.options);
      stmts.push([
        `INSERT INTO order_items (id, order_id, product_id, variant_id, name, size, color, extra, price, original_price, cost_price, qty)
         VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, NULL, ?)`,
        [
          newId(),
          id,
          hit?.product_id || '',
          hit?.id || '',
          String(item.name).slice(0, 200),
          size,
          color,
          item.price,
          item.original_price > item.price ? item.original_price : null,
          item.qty,
        ],
      ]);
    }
    stmts.push([
      'INSERT INTO order_events (id, order_id, status, at) VALUES (?, ?, ?, ?)',
      [newId(), id, order.status, at],
    ]);
    if (order.tracking)
      stmts.push([
        'INSERT INTO order_tracking (order_id, carrier, tracking_number, tracking_url, shipped_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          id,
          order.tracking.carrier.slice(0, 40),
          order.tracking.number.slice(0, 60),
          order.tracking.url.slice(0, 300),
          at,
          at,
        ],
      ]);
    if (order.paid && order.payment_method !== 'cod')
      stmts.push(
        markPaidStatement(id, {
          via: order.payment_method,
          amount: order.total,
          note: 'Imported',
          by: 'Import',
          at,
        }),
      );
    added++;
  }
  if (unmatched)
    warnings.push({
      sheet: 'Orders',
      message: `${unmatched} order line${unmatched === 1 ? '' : 's'} could not be matched to a product here (no matching SKU). They show with their name and price, without a link to the product. Import products first, and give them SKUs, to match more.`,
    });
  if (!dry)
    for (let index = 0; index < stmts.length; index += 60)
      await db.batch(stmts.slice(index, index + 60));
  return { added, skipped, warnings, errors: [], count: orders.length };
}
