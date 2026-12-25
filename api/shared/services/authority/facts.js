// Turns a counter sale (or a refund of one) into plain facts every authority's format is built from.
// Prices already contain the tax when the store says so; the tax is the amount frozen on the order, shared over the lines.
import { allocate } from '../../lib/allocate.js';
import { money2, pkTime, SetupError } from './common.js';

export { SetupError };

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

export async function saleFacts(db, orderId) {
  const row = await db.first(
    `SELECT o.id, o.order_number, o.created_at, o.customer_name, o.discount, o.subtotal, o.total, o.tax, o.tax_note, o.tax_included, f.branch_id
     FROM orders o JOIN order_fulfilment f ON f.order_id = o.id WHERE o.id = ?`,
    [orderId],
  );
  if (!row) throw new SetupError('The sale could not be found.');
  const items = await db.all(
    'SELECT id, product_id, name, qty, price, tax_rate FROM order_items WHERE order_id = ? ORDER BY id',
    [orderId],
  );
  const pays = await db
    .all('SELECT method FROM pos_payments WHERE order_id = ?', [orderId])
    .catch(() => []);
  const note = parse(row.tax_note) || {};
  const included = Number(row.tax_included ?? 1) !== 0;
  const gross = items.map((item) => Number(item.price) * Number(item.qty));
  const cut = allocate(Math.round(Number(row.discount) || 0), gross);
  const rates = items.map((item) =>
    item.tax_rate == null ? Number(note.rate) || 0 : Number(item.tax_rate) || 0,
  );
  const paid = gross.map((item, index) => item - cut[index]);
  const weight = paid.map((item, index) =>
    included ? (item * rates[index]) / (100 + rates[index]) : (item * rates[index]) / 100,
  );
  const tax = allocate(Math.round(Number(row.tax) || 0), weight);
  const lines = items.map((item, index) => {
    const excl = included ? paid[index] - tax[index] : paid[index];
    // what the discount was before tax, so sale value - discount + tax is exactly what was paid
    const discount = money2(included ? cut[index] / (1 + rates[index] / 100) : cut[index]);
    return {
      id: item.id,
      productId: item.product_id,
      name: String(item.name).slice(0, 120),
      qty: Number(item.qty),
      rate: rates[index],
      saleValue: money2(excl + discount),
      discount,
      tax: money2(tax[index]),
      total: money2(excl + tax[index]),
    };
  });
  const methods = new Set(pays.map((pay) => pay.method));
  return {
    orderId: row.id,
    branchId: row.branch_id,
    usin: String(row.order_number).slice(0, 50),
    dateTime: pkTime(row.created_at),
    buyer: (row.customer_name || '').trim(),
    payment: methods.size > 1 ? 'mixed' : methods.has('card') ? 'card' : 'cash',
    taxNote: note,
    lines,
    ...totals(lines),
  };
}

function totals(lines) {
  const sum = (callback) =>
    money2(lines.reduce((currentTotal, line) => currentTotal + callback(line), 0));
  const saleValue = sum((line) => line.saleValue);
  const tax = sum((line) => line.tax);
  const discount = sum((line) => line.discount);
  const total = sum((line) => line.total);
  return {
    saleValue,
    tax,
    discount,
    total,
    qty: lines.reduce((currentTotal, line) => currentTotal + line.qty, 0),
    // one rate for authorities that take a single rate per invoice: the real one when every line has it
    rate:
      new Set(lines.map((line) => line.rate)).size === 1
        ? lines[0].rate
        : money2(saleValue - discount > 0 ? (tax / (saleValue - discount)) * 100 : 0),
  };
}

// A refund as a credit note: what went back, line by line, at the rates of the sale.
export async function noteFacts(db, refundId) {
  const row = await db.first('SELECT * FROM pos_refunds WHERE id = ?', [refundId]);
  if (!row) throw new SetupError('The refund could not be found.');
  const sale = await saleFacts(db, row.order_id);
  const back = await db.all(
    'SELECT order_item_id, qty, amount FROM pos_refund_items WHERE refund_id = ?',
    [refundId],
  );
  const nth =
    (
      await db.all('SELECT id FROM pos_refunds WHERE order_id = ? ORDER BY created_at, id', [
        row.order_id,
      ])
    ).findIndex((item) => item.id === refundId) + 1;
  const byItem = new Map(sale.lines.map((line) => [line.id, line]));
  const lines = [];
  for (const item of back) {
    const line = byItem.get(item.order_item_id);
    if (!line) continue;
    const total = Number(item.amount);
    const share = line.total > 0 ? line.tax / line.total : 0;
    const tax = money2(total * share);
    lines.push({
      ...line,
      qty: Number(item.qty),
      total: money2(total),
      tax,
      saleValue: money2(total - tax),
      discount: 0,
    });
  }
  // the refund's own amount is the truth; a rounding difference goes on the biggest line
  const diff = money2(Number(row.amount) - lines.reduce((total, line) => total + line.total, 0));
  if (diff && lines.length) {
    const big = lines.reduce(
      (accumulator, line) => (line.total > accumulator.total ? line : accumulator),
      lines[0],
    );
    big.total = money2(big.total + diff);
    big.saleValue = money2(big.total - big.tax);
  }
  return {
    ...sale,
    usin: `${sale.usin}-CN${nth}`.slice(0, 50),
    refUsin: sale.usin,
    dateTime: pkTime(row.created_at),
    reason: row.reason || 'Refund',
    lines,
    ...totals(lines),
  };
}
