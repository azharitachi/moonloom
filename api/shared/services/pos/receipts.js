// The receipt for a sale and the list of past sales.
import { notFound } from '../../lib/http.js';
import { optionText as optText } from '../../lib/options.js';
import * as loyalty from '../loyalty/index.js';
import { receipts as reportReceipts } from '../taxReporting/index.js';
import { getSettings } from './settings.js';
import { sum } from './shared.js';
import { openShiftOf } from './shifts.js';

// ---- the receipt ------------------------------------------------------------------------------------------------------------------------
const optionText = (index) => optText(index, null, { sizeFirst: true });

export async function receipt(db, orderId) {
  const row = await db.first(
    `SELECT o.*, s.cashier_name, s.tendered, s.change_due, s.manual_discount, s.shift_id, f.branch_id, f.branch_name, f.branch_phone, f.branch_address
     FROM orders o JOIN pos_sales s ON s.order_id = o.id JOIN order_fulfilment f ON f.order_id = o.id WHERE o.id = ?`,
    [orderId],
  );
  if (!row) throw notFound('Sale not found');
  const [items, pays, refunds, settings] = await Promise.all([
    db.all(
      'SELECT id, name, size, color, extra, price, original_price, qty, tax_rate FROM order_items WHERE order_id = ?',
      [orderId],
    ),
    db.all('SELECT method, amount, reference FROM pos_payments WHERE order_id = ?', [orderId]),
    db.all(
      'SELECT id, amount, method, reason, restocked, cashier_name, created_at FROM pos_refunds WHERE order_id = ? ORDER BY created_at',
      [orderId],
    ),
    getSettings(db),
  ]);
  const ri = await db.all(
    'SELECT order_item_id, SUM(qty) AS qty FROM pos_refund_items WHERE refund_id IN (SELECT id FROM pos_refunds WHERE order_id = ?) GROUP BY order_item_id',
    [orderId],
  );
  const back = new Map(ri.map((item) => [item.order_item_id, Number(item.qty)]));
  return {
    id: row.id,
    order_number: row.order_number,
    created_at: row.created_at,
    status: row.status,
    branch: {
      id: row.branch_id,
      name: row.branch_name,
      phone: row.branch_phone,
      address: row.branch_address,
    },
    cashier: row.cashier_name,
    customer:
      row.customer_name === 'Walk-in customer'
        ? null
        : { name: row.customer_name, phone: row.phone === '-' ? null : row.phone },
    items: items.map((item) => ({
      id: item.id,
      name: item.name,
      option: optionText(item),
      qty: Number(item.qty),
      price: Number(item.price),
      original_price: item.original_price == null ? null : Number(item.original_price),
      line_total: Number(item.price) * Number(item.qty),
      tax_rate: item.tax_rate == null ? null : Number(item.tax_rate),
      refunded_qty: back.get(item.id) || 0,
    })),
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    manual_discount: Number(row.manual_discount),
    total: Number(row.total),
    fee: Number(row.shipping) || 0,
    tax: Number(row.tax) || 0,
    tax_included: Number(row.tax_included ?? 1) !== 0,
    tax_info: (() => {
      try {
        return row.tax_note ? JSON.parse(row.tax_note) : null;
      } catch {
        return null;
      }
    })(),
    discount_note: (() => {
      try {
        return JSON.parse(row.discount_note || '[]');
      } catch {
        return [];
      }
    })(),
    payments: pays.map((pay) => ({
      method: pay.method,
      amount: Number(pay.amount),
      reference: pay.reference,
    })),
    tendered: Number(row.tendered),
    change_due: Number(row.change_due),
    refunds: refunds.map((refund) => ({
      ...refund,
      amount: Number(refund.amount),
      restocked: !!Number(refund.restocked),
    })),
    refunded_total: sum(refunds, (refund) => refund.amount),
    prescription: await db
      .first(
        'SELECT p.patient_name, p.doctor_name FROM order_prescriptions op JOIN prescriptions p ON p.id = op.prescription_id WHERE op.order_id = ? LIMIT 1',
        [orderId],
      )
      .catch(() => null),
    ...(await reportReceipts(db, orderId)), // fbr, authority: what each reporter printed for this sale
    loyalty: await loyalty.receiptBlock(db, orderId).catch(() => null),
    header: settings.receipt_header,
    footer: settings.receipt_footer,
    paper: settings.paper,
  };
}

export async function listSales(
  db,
  cashier,
  { scope = 'shift', q: query = '', page = 1, limit = 20 } = {},
) {
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const pg = Math.max(1, Number(page) || 1);
  const conds = ['s.branch_id = ?'];
  const params = [cashier.branch.id];
  if (scope === 'shift') {
    const sh = await openShiftOf(db, cashier.id);
    conds.push('s.shift_id = ?');
    params.push(sh?.id || 'none');
  } else if (scope === 'mine') {
    conds.push('s.cashier_id = ?');
    params.push(cashier.id);
  }
  const term = String(query).trim().toUpperCase().replace(/[%_]/g, '');
  if (term) {
    conds.push('UPPER(o.order_number) LIKE ?');
    params.push(`%${term}%`);
  }
  const where = conds.join(' AND ');
  const rows = await db.all(
    `SELECT o.id, o.order_number, o.total, o.status, o.created_at, s.cashier_name,
       (SELECT COALESCE(SUM(r.amount), 0) FROM pos_refunds r WHERE r.order_id = o.id) AS refunded
     FROM pos_sales s JOIN orders o ON o.id = s.order_id WHERE ${where} ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
    [...params, lim, (pg - 1) * lim],
  );
  const row = await db.first(
    `SELECT CAST(COUNT(*) AS INTEGER) AS n FROM pos_sales s JOIN orders o ON o.id = s.order_id WHERE ${where}`,
    params,
  );
  return {
    items: rows.map((record) => ({
      ...record,
      total: Number(record.total),
      refunded: Number(record.refunded),
    })),
    total: row.n,
    page: pg,
    limit: lim,
  };
}

export async function saleOf(db, cashier, id) {
  const hit = await db.first(
    'SELECT order_id FROM pos_sales WHERE order_id = ? AND branch_id = ?',
    [id, cashier.branch.id],
  );
  if (!hit) throw notFound('Sale not found'); // another branch's sale looks like it does not exist
  return receipt(db, id);
}
