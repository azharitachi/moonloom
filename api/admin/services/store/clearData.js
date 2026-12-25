import { badRequest } from '../../../shared/lib/http.js';

// "Clear all store data": everything the shop has built up, in one atomic step. Kept: the admin login(s), the store's look and settings
// (the `settings` table), and what the service owner switched on (plan, add-ons, limits). Children are deleted before their parents.
const WIPE = [
  // FBR (the business details and mode stay; they are settings)
  'fbr_invoices',
  'authority_invoices',
  'branch_fbr',
  'product_tax',
  // till
  'pos_refund_items',
  'pos_refunds',
  'pos_payments',
  'pos_sales',
  'pos_holds',
  'pos_pin_fails',
  'pos_shifts',
  'pos_cashiers',
  // stock ledger, transfers, expiry
  'stock_transfer_events',
  'stock_transfer_items',
  'stock_transfers',
  'stock_receipt_items',
  'stock_receipts',
  'stock_adjustments',
  'order_batches',
  'stock_movements',
  'stock_batches',
  'stock_levels',
  'product_expiry',
  'warehouse_stock',
  'warehouse_staff',
  'warehouses',
  // prescriptions
  'order_prescriptions',
  'order_rx',
  'prescriptions',
  'product_rx',
  'rx_staff',
  // loyalty points (the rules stay; they are settings)
  'loyalty_orders',
  'loyalty_ledger',
  'loyalty_members',
  // orders
  'order_shipment_events',
  'order_shipments',
  'order_payment_proofs',
  'order_payments',
  'order_fulfilment',
  'order_slots',
  'order_return_media',
  'order_returns',
  'order_events',
  'order_tracking',
  'order_items',
  'orders',
  'track_attempts',
  // branches
  'branch_stock',
  'branch_staff',
  'branches',
  // catalogue
  'product_notify',
  'product_reviews',
  'product_views',
  'product_launch',
  'discount_items',
  'discounts',
  'wishlist',
  'variant_barcodes',
  'product_filter_values',
  'product_variants',
  'products',
  'categories',
  // customers
  'user_addresses',
  'user_prefs',
  'email_log',
];

const CONFIRM_WORD = 'delete';

const COUNTS = [
  ['products', 'SELECT COUNT(*) AS n FROM products'],
  ['categories', 'SELECT COUNT(*) AS n FROM categories'],
  ['orders', 'SELECT COUNT(*) AS n FROM orders'],
  ['customers', "SELECT COUNT(*) AS n FROM users WHERE role = 'customer'"],
  ['staff', "SELECT COUNT(*) AS n FROM users WHERE role NOT IN ('customer', 'admin')"],
  ['branches', 'SELECT COUNT(*) AS n FROM branches'],
  ['warehouses', 'SELECT COUNT(*) AS n FROM warehouses'],
  ['promotions', 'SELECT COUNT(*) AS n FROM discounts'],
  ['prescriptions', 'SELECT COUNT(*) AS n FROM prescriptions'],
];

// What would go: shown in the confirmation panel so nobody deletes by accident.
export async function preview(db) {
  const out = {};
  for (const [key, sql] of COUNTS) out[key] = Number((await db.first(sql))?.n || 0);
  return out;
}

export async function clearAll(db, { confirm }) {
  if (
    String(confirm ?? '')
      .trim()
      .toLowerCase() !== CONFIRM_WORD
  )
    throw badRequest(`Type ${CONFIRM_WORD} to confirm.`);
  const cleared = await preview(db);
  await db.batch([
    ...WIPE.map((item) => [`DELETE FROM ${item}`, []]),
    [
      "DELETE FROM filter_values WHERE filter_id IN (SELECT id FROM filters WHERE type = 'custom')",
      [],
    ],
    ["DELETE FROM filters WHERE type = 'custom'", []], // the built-in Colour / Size filters stay; their values were set per product
    ["DELETE FROM users WHERE role <> 'admin'", []],
  ]);
  return { cleared };
}
