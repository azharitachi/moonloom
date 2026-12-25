// Turns a counter sale (or a refund of one) into the JSON FBR wants. Prices in Moonloom include sales tax, so the tax is carved out of
// what the customer actually paid (after promotions and any cashier discount): value excluding tax = paid / (1 + rate).
import { effectiveTax, getStore, profileOfBranch } from './config.js';
import { money2, pkDay, scenarioForSaleType } from './rules.js';
import { allocate } from '../../lib/allocate.js';
import { SetupError } from '../outbox/index.js';
import { optionText as optText } from '../../lib/options.js';

// Something is missing in the setup (not FBR's fault). Shown to the owner so they can fix it and press Retry.
export { SetupError };

export { allocate };

function itemFor(paid, qty, tax, description) {
  const missing = ['hs_code', 'uom', 'sale_type', 'rate'].filter((item) => !tax[item]);
  if (missing.length)
    throw new SetupError(
      `"${description}" has no ${missing.map((item) => ({ hs_code: 'HS code', uom: 'unit', sale_type: 'sale type', rate: 'tax rate' })[item]).join(', ')}. Set it on the product or in the store defaults.`,
    );
  const result = Number(tax.rate_value) || 0;
  const excl = money2(paid / (1 + result / 100));
  return {
    hsCode: tax.hs_code,
    productDescription: description,
    rate: tax.rate,
    uoM: tax.uom,
    quantity: qty,
    totalValues: money2(paid),
    valueSalesExcludingST: excl,
    fixedNotifiedValueOrRetailPrice: tax.fixed_value ? money2(tax.fixed_value * qty) : 0,
    salesTaxApplicable: money2(paid - excl),
    salesTaxWithheldAtSource: 0,
    extraTax: 0,
    furtherTax: 0,
    sroScheduleNo: tax.sro_schedule || '',
    fedPayable: 0,
    discount: 0,
    saleType: tax.sale_type,
    sroItemSerialNo: tax.sro_item_serial || '',
  };
}

function seller(profile, posId) {
  if (!profile)
    throw new SetupError(
      'The business is not set up. Enter its NTN and address under Admin → FBR.',
    );
  return {
    sellerNTNCNIC: profile.ntn,
    sellerBusinessName: profile.business_name,
    sellerProvince: profile.province,
    sellerAddress: profile.address,
    _posId: posId,
  };
}
const strip = ({ _posId, ...rest }) => rest;

// ---- a sale ------------------------------------------------------------------------------------------------------------------------------------
export async function buildSale(db, orderId, env) {
  const row = await db.first(
    `SELECT o.id, o.created_at, o.customer_name, o.discount, o.subtotal, o.total, f.branch_id, f.branch_address
     FROM orders o JOIN order_fulfilment f ON f.order_id = o.id WHERE o.id = ?`,
    [orderId],
  );
  if (!row) throw new SetupError('The sale could not be found.');
  const items = await db.all(
    'SELECT oi.id, oi.product_id, oi.name, oi.size, oi.color, oi.extra, oi.price, oi.qty FROM order_items oi WHERE oi.order_id = ? ORDER BY oi.id',
    [orderId],
  );
  const [{ profile, isDefault, posId }, taxes] = await Promise.all([
    profileOfBranch(db, row.branch_id),
    effectiveTax(db, [...new Set(items.map((item) => item.product_id))]),
  ]);
  const head = seller(profile, posId);
  const gross = items.map((item) => Number(item.price) * Number(item.qty));
  const cut = allocate(Number(row.discount) || 0, gross);
  const lines = items.map((item, index) => {
    const desc = [item.name, optText(item, null, { sizeFirst: true })]
      .filter(Boolean)
      .join(' ')
      .slice(0, 200);
    const tax = taxes.get(item.product_id);
    const paid = gross[index] - cut[index];
    return { order_item_id: item.id, tax, paid, item: itemFor(paid, Number(item.qty), tax, desc) };
  });
  const sale = lines[0]?.tax.sale_type || (await getStore(db)).defaults.sale_type;
  const request = {
    invoiceType: 'Sale Invoice',
    invoiceDate: pkDay(row.created_at),
    ...strip(head),
    buyerNTNCNIC: '',
    buyerBusinessName: (row.customer_name || 'Walk-in customer').slice(0, 100),
    buyerProvince: profile.province,
    buyerAddress: (row.branch_address || profile.address).slice(0, 200),
    buyerRegistrationType: 'Unregistered',
    ...(env === 'production' ? {} : { scenarioId: scenarioForSaleType(sale) }),
    items: lines.map((line) => line.item),
  };
  return {
    request,
    profile,
    isDefault,
    posId,
    branchId: row.branch_id,
    total: lines.reduce((total, line) => total + line.paid, 0),
    tax: Math.round(lines.reduce((total, line) => total + line.item.salesTaxApplicable, 0)),
    meta: { lines: lines.map((line) => ({ order_item_id: line.order_item_id, tax: line.tax })) },
  };
}

// ---- a credit note for a refund --------------------------------------------------------------------------------------------------------
export async function buildNote(db, refundId, env) {
  const row = await db.first('SELECT id, order_id, created_at FROM pos_refunds WHERE id = ?', [
    refundId,
  ]);
  if (!row) throw new SetupError('The refund could not be found.');
  const orig = await db.first('SELECT * FROM fbr_invoices WHERE kind = ? AND ref_id = ?', [
    'sale',
    row.order_id,
  ]);
  if (!orig) throw new SetupError('The sale was never sent to FBR, so it cannot be credited.');
  const base = await buildSale(db, row.order_id, env);
  const meta = JSON.parse(orig.meta || '{"lines":[]}');
  const taxOf = new Map(meta.lines.map((line) => [line.order_item_id, line.tax]));
  const ri = await db.all(
    `SELECT i.order_item_id, i.qty, i.amount, oi.name, oi.size, oi.color, oi.extra, oi.product_id FROM pos_refund_items i JOIN order_items oi ON oi.id = i.order_item_id WHERE i.refund_id = ?`,
    [refundId],
  );
  const items = ri.map((item) => {
    const tax =
      taxOf.get(item.order_item_id) ||
      base.meta.lines.find((line) => line.order_item_id === item.order_item_id)?.tax;
    const desc = [item.name, optText(item, null, { sizeFirst: true })]
      .filter(Boolean)
      .join(' ')
      .slice(0, 200);
    return itemFor(Number(item.amount), Number(item.qty), tax, desc);
  });
  return {
    request: {
      ...base.request,
      invoiceType: 'Debit Note',
      invoiceDate: pkDay(row.created_at),
      invoiceRefNo: orig.invoice_number || '',
      items,
    },
    profile: base.profile,
    isDefault: base.isDefault,
    posId: base.posId,
    branchId: base.branchId,
    total: ri.reduce((total, item) => total + Number(item.amount), 0),
    tax: Math.round(items.reduce((total, item) => total + item.salesTaxApplicable, 0)),
    meta: {},
    refInvoiceNumber: orig.invoice_number || '',
    refStatus: orig.status,
  };
}
