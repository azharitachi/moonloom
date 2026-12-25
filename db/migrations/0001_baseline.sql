-- 0001_baseline: every table the shop had when versioned migrations began.
--
-- This file is FROZEN. Every statement is CREATE ... IF NOT EXISTS, so it is safe on a database made by the old single
-- file db/migration.sql, and on a new one. Never edit it again: put every later change in a NEW numbered file
-- (npm run db:new -- <what_it_does>). See "Database migrations" in the README.
--
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  price INTEGER NOT NULL,
  compare_at_price INTEGER,
  cost_price INTEGER,      -- what the seller paid per item (admin only, never sent to shoppers)
  images TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size TEXT NOT NULL,
  color TEXT NOT NULL,
  sku TEXT,
  stock INTEGER NOT NULL DEFAULT 0,
  price INTEGER,           -- optional: this variant's own price (NULL = same as the product price)
  cost_price INTEGER,      -- optional: this variant's own purchase price (NULL = same as the product's)
  extra TEXT NOT NULL DEFAULT '{}'  -- the values of the extra product options, e.g. {"material":"Cotton"} (Size and Colour have their own columns)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  user_id TEXT,
  customer_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  notes TEXT,
  payment_method TEXT NOT NULL,
  subtotal INTEGER NOT NULL,
  shipping INTEGER NOT NULL,
  total INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  ip TEXT,                 -- caller address, used for the per-hour order limit
  discount INTEGER NOT NULL DEFAULT 0,  -- bundle / order-level savings taken off (item price cuts are already in order_items.price)
  coupon_code TEXT,        -- code the shopper entered, if any
  discount_note TEXT,      -- JSON: [{ name, amount }] promotions that were applied
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_ip ON orders (ip, created_at);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  size TEXT NOT NULL,
  color TEXT NOT NULL,
  extra TEXT NOT NULL DEFAULT '{}', -- extra product options of the variant at the time of the order
  price INTEGER NOT NULL,           -- unit price actually paid (after any product/variant discount)
  original_price INTEGER,           -- unit price before the discount (NULL = no discount)
  cost_price INTEGER,               -- seller's purchase price per item at the time of the order (NULL = was not set); admin only
  qty INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- The service subscription of this deployment (one row, id = 1). Written only by scripts/onboard-customer.mjs and
-- scripts/subscription.mjs, never by the app. No row = no limit (development, or a store you run yourself).
CREATE TABLE IF NOT EXISTS subscription (
  id INTEGER PRIMARY KEY,
  customer TEXT,
  plan TEXT,
  started_at TEXT,
  expires_at TEXT NOT NULL,      -- ISO time in UTC; the store works until this moment
  support_name TEXT,
  support_email TEXT,
  support_phone TEXT,
  support_whatsapp TEXT,
  support_hours TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscription_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  action TEXT NOT NULL,          -- onboard | extend | set | expire | support
  expires_at TEXT,
  note TEXT
);

-- Storefront filters, fully admin-defined.
-- type: category | price | size | color are built in (data comes from products/variants),
--       option = an extra product option added under Appearance -> Product options (values come from variants),
--       custom filters (Brand, Material, Type ...) own their values.
CREATE TABLE IF NOT EXISTS filters (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom',
  display TEXT NOT NULL DEFAULT 'chips',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  collapsed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS filter_values (
  id TEXT PRIMARY KEY,
  filter_id TEXT NOT NULL REFERENCES filters(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  slug TEXT NOT NULL,
  swatch TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS product_filter_values (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  value_id TEXT NOT NULL REFERENCES filter_values(id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, value_id)
);

CREATE INDEX IF NOT EXISTS idx_filter_values_filter ON filter_values(filter_id);
CREATE INDEX IF NOT EXISTS idx_pfv_value ON product_filter_values(value_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS user_addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_prefs (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL
);

-- Log of emails sent through Resend (latest 200 are kept)
CREATE TABLE IF NOT EXISTS email_log (
  id TEXT PRIMARY KEY,
  template TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL
);

-- Promotions and discounts.
--   kind: product (all variants of chosen products) | variant (chosen variants) | bundle (items together) | order (whole cart)
--   type: percent | amount (Rs. off) | fixed (bundle price)
--   Without a code a promotion applies by itself while it is live; with a code only when the shopper types it.
CREATE TABLE IF NOT EXISTS discounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  kind TEXT NOT NULL,
  type TEXT NOT NULL,
  value INTEGER NOT NULL,
  starts_at TEXT,                   -- NULL = already started
  ends_at TEXT,                     -- NULL = never ends
  is_active INTEGER NOT NULL DEFAULT 1,
  code TEXT,
  min_order INTEGER NOT NULL DEFAULT 0,
  usage_limit INTEGER,              -- NULL = unlimited orders
  used_count INTEGER NOT NULL DEFAULT 0,
  badge TEXT,                       -- short label on product cards, e.g. "Eid Sale"
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discount_items (
  id TEXT PRIMARY KEY,
  discount_id TEXT NOT NULL REFERENCES discounts(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT,                  -- NULL = every variant of the product
  qty INTEGER NOT NULL DEFAULT 1    -- bundles: how many of this item
);
CREATE INDEX IF NOT EXISTS idx_discount_items_discount ON discount_items(discount_id);
CREATE INDEX IF NOT EXISTS idx_discount_items_product ON discount_items(product_id);

-- Saved items (heart button) for signed-in shoppers
CREATE TABLE IF NOT EXISTS wishlist (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, product_id)
);

-- Where a shipped order is: courier, tracking number and the link customers open to follow the parcel.
-- A separate table (not extra columns on orders) so this migration can be run again on any existing store.
CREATE TABLE IF NOT EXISTS order_tracking (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  carrier TEXT NOT NULL DEFAULT '',
  tracking_number TEXT NOT NULL DEFAULT '',
  tracking_url TEXT NOT NULL DEFAULT '',
  shipped_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- A log of every status an order has been in (so "delivered on …" is known, e.g. for the return window).
CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id);

-- Returns: asked for by the customer (status "requested") or entered by the seller (straight to "received").
-- requested -> approved | rejected -> received.  `items` is JSON: [{ "item_id", "name", "qty", "price" }].
CREATE TABLE IF NOT EXISTS order_returns (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',          -- what the customer wrote
  seller_note TEXT NOT NULL DEFAULT '',   -- what the seller wrote (why rejected, how the refund was paid)
  items TEXT NOT NULL,
  refund INTEGER NOT NULL DEFAULT 0,
  restocked INTEGER NOT NULL DEFAULT 0,
  by_seller INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_returns_order ON order_returns(order_id);

-- Photos and videos a customer attached to a return request (the files themselves live in R2 under /api/media/returns/…).
CREATE TABLE IF NOT EXISTS order_return_media (
  id TEXT PRIMARY KEY,
  return_id TEXT NOT NULL REFERENCES order_returns(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  kind TEXT NOT NULL,                      -- image | video
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_return_media_return ON order_return_media(return_id);

-- Failed "track my order" look-ups per network address, so order numbers cannot be guessed (see services/trackService.js)
CREATE TABLE IF NOT EXISTS track_attempts (
  ip TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_track_attempts ON track_attempts (ip, at);

-- How much this store may hold, set by whoever sells the service (scripts/onboard-customer.mjs, the Console, scripts/customer.mjs).
-- The app only READS it: no API route can change it, so a stolen admin login cannot lift the limits. 0 = no limit. No row = no limit.
CREATE TABLE IF NOT EXISTS store_limits (
  id INTEGER PRIMARY KEY,
  max_products INTEGER NOT NULL DEFAULT 0,
  max_categories INTEGER NOT NULL DEFAULT 0,
  max_promotions INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- Upcoming ("coming soon") products. A row here marks the product as upcoming; no row = a normal product.
-- A separate table (not extra columns on products) so this migration can be run again on any existing store.
--   launch_at  when it goes on sale by itself (NULL = date to be announced)
--   price_tba  1 = the price is not announced yet; the shop hides it and the product cannot be bought until the row is removed
--   teaser     1 = show it in the shop as "coming soon"; 0 = keep it hidden until it launches
CREATE TABLE IF NOT EXISTS product_launch (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  launch_at TEXT,
  price_tba INTEGER NOT NULL DEFAULT 0,
  teaser INTEGER NOT NULL DEFAULT 1
);

-- Shoppers who asked to be told when an upcoming product launches.
-- "People who viewed this also viewed": one row per anonymous visitor and product (the visitor is a random id the browser makes up, never a person)
CREATE TABLE IF NOT EXISTS product_views (
  visitor TEXT NOT NULL,
  product_id TEXT NOT NULL,
  viewed_at TEXT NOT NULL,
  PRIMARY KEY (visitor, product_id)
);
CREATE INDEX IF NOT EXISTS idx_product_views_product ON product_views(product_id);
CREATE INDEX IF NOT EXISTS idx_product_views_at ON product_views(viewed_at);

CREATE TABLE IF NOT EXISTS product_notify (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (product_id, email)
);
CREATE INDEX IF NOT EXISTS idx_product_notify_product ON product_notify(product_id);

-- Branches (physical stores). Optional: only used when the service owner turns it on for this store (store_fulfilment).
-- Online-only stores have no rows here and behave exactly as before.
CREATE TABLE IF NOT EXISTS store_fulfilment (
  id INTEGER PRIMARY KEY,
  branches_enabled INTEGER NOT NULL DEFAULT 0,
  max_branches INTEGER NOT NULL DEFAULT 0,   -- 0 = no limit
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  phone TEXT,
  email TEXT,                                 -- new orders for this branch are emailed here
  hours TEXT,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  delivers INTEGER NOT NULL DEFAULT 1,
  pickup INTEGER NOT NULL DEFAULT 1,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 0,  -- delivery radius, 0 = no limit
  delivery_fee INTEGER,                       -- NULL = the store's normal delivery fee
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- How many of each variant a branch has. product_variants.stock stays the total over active branches, so the shop,
-- sold-out labels and limits keep working unchanged.
CREATE TABLE IF NOT EXISTS branch_stock (
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  stock INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (branch_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_branch_stock_variant ON branch_stock(variant_id);

-- Staff who may only see and handle one branch's orders and stock.
CREATE TABLE IF NOT EXISTS branch_staff (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_branch_staff_branch ON branch_staff(branch_id);

-- Which branch handles an order, and how (delivery or pickup). The name and contact are copied so old orders stay readable.
CREATE TABLE IF NOT EXISTS order_fulfilment (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL,                       -- delivery | pickup
  branch_id TEXT REFERENCES branches(id) ON DELETE SET NULL,
  branch_name TEXT NOT NULL,
  branch_phone TEXT,
  branch_address TEXT,
  distance_km DOUBLE PRECISION,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  assigned_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_fulfilment_branch ON order_fulfilment(branch_id);

-- ---------------------------------------------------------------------------------------------------------------------
-- POS (the till at a branch counter). Optional add-on, switched on by the service owner (store_pos) and only for stores that
-- use branches. Online-only stores have no rows here.
CREATE TABLE IF NOT EXISTS store_pos (
  id INTEGER PRIMARY KEY,
  pos_enabled INTEGER NOT NULL DEFAULT 0,
  max_cashiers INTEGER NOT NULL DEFAULT 0,    -- 0 = no limit
  updated_at TEXT NOT NULL
);

-- Barcodes of variants (what the scanner reads). One barcode belongs to one variant, in the whole store.
CREATE TABLE IF NOT EXISTS variant_barcodes (
  barcode TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_variant_barcodes_variant ON variant_barcodes(variant_id);

-- Cashiers: a login for ONE branch's till (users.role = 'cashier') and what they may do there.
CREATE TABLE IF NOT EXISTS pos_cashiers (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  max_discount_pct INTEGER NOT NULL DEFAULT 0,   -- biggest discount the cashier may give alone (a manager PIN allows more)
  can_refund INTEGER NOT NULL DEFAULT 0          -- 0 = refunds need the manager PIN
);
CREATE INDEX IF NOT EXISTS idx_pos_cashiers_branch ON pos_cashiers(branch_id);

CREATE TABLE IF NOT EXISTS pos_settings (
  id INTEGER PRIMARY KEY,
  manager_pin_hash TEXT,
  receipt_header TEXT,
  receipt_footer TEXT,
  paper TEXT NOT NULL DEFAULT '80mm',            -- 58mm | 80mm | A4
  updated_at TEXT NOT NULL
);

-- A cashier's working period at the till. The names are copied so reports stay readable after a login or branch is removed.
CREATE TABLE IF NOT EXISTS pos_shifts (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  opened_at TEXT NOT NULL,
  opening_cash INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT,
  expected_cash INTEGER,                        -- opening cash + cash taken - cash refunded, worked out when the shift is closed
  counted_cash INTEGER,
  note TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pos_shift_one_open ON pos_shifts (cashier_id) WHERE closed_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pos_shift_branch ON pos_shifts (branch_id, opened_at);

-- One row per counter sale (the sale itself is an ordinary order with fulfilment method "walkin").
CREATE TABLE IF NOT EXISTS pos_sales (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL UNIQUE,               -- made by the till; sending the same sale twice never records it twice
  branch_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  manual_discount INTEGER NOT NULL DEFAULT 0,
  tendered INTEGER NOT NULL DEFAULT 0,          -- cash handed over
  change_due INTEGER NOT NULL DEFAULT 0,
  approved_by TEXT,                             -- set when a manager PIN allowed a bigger discount
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pos_sales_shift ON pos_sales (shift_id);
CREATE INDEX IF NOT EXISTS idx_pos_sales_branch ON pos_sales (branch_id, created_at);

CREATE TABLE IF NOT EXISTS pos_payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method TEXT NOT NULL,                         -- cash | card | wallet
  amount INTEGER NOT NULL,                      -- the part of the total paid this way (cash: without the change given back)
  reference TEXT
);
CREATE INDEX IF NOT EXISTS idx_pos_payments_order ON pos_payments (order_id);

CREATE TABLE IF NOT EXISTS pos_refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shift_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,                         -- cash | card | wallet: how the money went back
  reason TEXT,
  restocked INTEGER NOT NULL DEFAULT 1,
  approved_by TEXT,                             -- set when a manager PIN allowed it
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pos_refunds_order ON pos_refunds (order_id);
CREATE INDEX IF NOT EXISTS idx_pos_refunds_shift ON pos_refunds (shift_id);

CREATE TABLE IF NOT EXISTS pos_refund_items (
  refund_id TEXT NOT NULL REFERENCES pos_refunds(id) ON DELETE CASCADE,
  order_item_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  amount INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pos_refund_items_refund ON pos_refund_items (refund_id);

-- Carts put on hold so the next customer can be served.
CREATE TABLE IF NOT EXISTS pos_holds (
  id TEXT PRIMARY KEY,
  branch_id TEXT NOT NULL,
  cashier_id TEXT NOT NULL,
  label TEXT,
  cart TEXT NOT NULL,                           -- JSON
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pos_holds_cashier ON pos_holds (cashier_id);

-- Wrong manager PINs, so a PIN cannot be guessed at the till.
CREATE TABLE IF NOT EXISTS pos_pin_fails (
  cashier_id TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  last_at TEXT NOT NULL
);

-- Always empty. A statement inserts the same key twice when a check fails inside a batch, which rolls the whole batch back
-- (used so two tills selling the last item, or two refunds of the same item, cannot both succeed).
CREATE TABLE IF NOT EXISTS pos_guard (k TEXT PRIMARY KEY);

-- Pharmacy: prescriptions. An optional add-on switched on by the service owner (store_rx).
CREATE TABLE IF NOT EXISTS store_rx (
  id INTEGER PRIMARY KEY,
  rx_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
-- A row here = "prescription required" for that product
CREATE TABLE IF NOT EXISTS product_rx (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE
);
-- Pharmacist logins (role 'pharmacist'): they only review prescriptions
CREATE TABLE IF NOT EXISTS rx_staff (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  license_no TEXT
);
CREATE TABLE IF NOT EXISTS prescriptions (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,                 -- lets a guest (no account) see their own upload
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'online',  -- online | pos
  branch_id TEXT,
  patient_name TEXT NOT NULL,
  patient_phone TEXT,
  doctor_name TEXT NOT NULL,
  doctor_reg TEXT,
  file_key TEXT NOT NULL,              -- private object in R2 (never served by /api/media)
  file_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | rejected
  reject_reason TEXT,
  reviewer_id TEXT,
  reviewer_name TEXT,
  reviewed_at TEXT,
  valid_until TEXT,                    -- set when approved: until when it can be used again
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rx_status ON prescriptions (status, created_at);
CREATE INDEX IF NOT EXISTS idx_rx_user ON prescriptions (user_id);
-- The state of an order that contains prescription-only items. Shipping waits until it is 'approved'.
CREATE TABLE IF NOT EXISTS order_rx (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,                -- pending | approved | rejected
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_prescriptions (
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  prescription_id TEXT NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
  PRIMARY KEY (order_id, prescription_id)
);

-- ---------------------------------------------------------------------------------------------------------------------
-- Warehouses and the stock ledger. Optional add-on (store_warehouse), switched on by the service owner; it needs Branches.
-- Every stock change (a sale, a receipt, a transfer, a write-off, a count) is one row in stock_movements.
-- ---------------------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS store_warehouse (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  max_warehouses INTEGER NOT NULL DEFAULT 0,  -- 0 = no limit
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warehouses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT,
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT,
  is_central INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS warehouse_stock (
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  stock INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (warehouse_id, variant_id)
);
CREATE INDEX IF NOT EXISTS idx_warehouse_stock_variant ON warehouse_stock(variant_id);
-- Warehouse logins (role 'warehouse'): they only see their own warehouse
CREATE TABLE IF NOT EXISTS warehouse_staff (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  warehouse_id TEXT NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE
);

-- A row here = "this product has an expiry date": its stock is kept in batches
CREATE TABLE IF NOT EXISTS product_expiry (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE
);
-- Minimum stock a location wants to keep (below it, a request is suggested) and what to top up to
CREATE TABLE IF NOT EXISTS stock_levels (
  loc_type TEXT NOT NULL,                     -- branch | warehouse
  loc_id TEXT NOT NULL,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  min_qty INTEGER NOT NULL DEFAULT 0,
  target_qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (loc_type, loc_id, variant_id)
);
-- Stock of expiry products, one row per delivery. status: active | quarantine (expired, not for sale) | closed
CREATE TABLE IF NOT EXISTS stock_batches (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  loc_type TEXT NOT NULL,
  loc_id TEXT NOT NULL,
  batch_no TEXT,
  expiry_date TEXT,                           -- YYYY-MM-DD, NULL = not known yet
  qty INTEGER NOT NULL DEFAULT 0,
  unit_cost INTEGER,
  supplier TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_batches_loc ON stock_batches(loc_type, loc_id, variant_id, status, expiry_date);
-- Which batches an order took its items from, so a return puts them back in the same batch
CREATE TABLE IF NOT EXISTS order_batches (
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  PRIMARY KEY (order_id, variant_id, batch_id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  loc_type TEXT NOT NULL,
  loc_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  delta INTEGER NOT NULL,
  kind TEXT NOT NULL,                         -- sale | return | receive | transfer_out | transfer_in | writeoff | count | expired | opening | import | adjust
  ref_type TEXT,
  ref_id TEXT,
  batch_id TEXT,
  unit_cost INTEGER,
  note TEXT,
  by_user TEXT,
  by_name TEXT
);
CREATE INDEX IF NOT EXISTS idx_movements_loc ON stock_movements(loc_type, loc_id, at);
CREATE INDEX IF NOT EXISTS idx_movements_variant ON stock_movements(variant_id, at);

CREATE TABLE IF NOT EXISTS stock_receipts (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL,
  loc_type TEXT NOT NULL,
  loc_id TEXT NOT NULL,
  supplier TEXT,
  reference TEXT,
  note TEXT,
  by_user TEXT,
  by_name TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_receipt_items (
  receipt_id TEXT NOT NULL REFERENCES stock_receipts(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL,
  qty INTEGER NOT NULL,
  unit_cost INTEGER,
  batch_no TEXT,
  expiry_date TEXT
);

-- A request for stock from a warehouse (or a push from a warehouse). status: requested | approved | dispatched | received | rejected | cancelled
CREATE TABLE IF NOT EXISTS stock_transfers (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL,
  from_type TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_type TEXT NOT NULL,
  to_id TEXT NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  requested_by TEXT,
  requested_name TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON stock_transfers(status, created_at);
CREATE TABLE IF NOT EXISTS stock_transfer_items (
  transfer_id TEXT NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL,
  qty_requested INTEGER NOT NULL,
  qty_approved INTEGER,
  qty_sent INTEGER,
  qty_received INTEGER,
  batches TEXT,                               -- JSON: what left the source, so the destination gets the same batches
  PRIMARY KEY (transfer_id, variant_id)
);
CREATE TABLE IF NOT EXISTS stock_transfer_events (
  id TEXT PRIMARY KEY,
  transfer_id TEXT NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT,
  by_name TEXT,
  at TEXT NOT NULL
);

-- Write-offs and count corrections. They change stock only once approved (the owner approves; small ones approve themselves).
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL,
  loc_type TEXT NOT NULL,
  loc_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  batch_id TEXT,
  kind TEXT NOT NULL,                         -- writeoff | count
  reason TEXT NOT NULL,                       -- expired | damaged | lost | theft | returned_to_supplier | count_correction | other
  bearer TEXT,                                -- store | supplier (who bears the loss)
  qty INTEGER NOT NULL,                       -- units lost (write-off) or the signed correction (count)
  unit_cost INTEGER,
  value INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  photo_url TEXT,
  status TEXT NOT NULL,                       -- pending | approved | rejected
  created_by TEXT,
  created_name TEXT,
  decided_by TEXT,
  decided_name TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_adjust_status ON stock_adjustments(status, created_at);

-- Pakistan FBR digital invoicing. An optional add-on switched on by the service owner (store_fbr). Tokens are NOT stored here: they live
-- in the store's secret settings (FBR_SANDBOX_TOKEN, FBR_PRODUCTION_TOKEN; for other businesses FBR_SANDBOX_TOKEN_<KEY> ...).
CREATE TABLE IF NOT EXISTS store_fbr (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'mock',          -- mock (built-in test FBR) | sandbox | production
  default_profile TEXT,                       -- fbr_profiles.id used by branches that have no business of their own
  hs_code TEXT,                               -- what a product with no tax details of its own is sold as
  uom TEXT,
  sale_type TEXT,
  rate TEXT,                                  -- as FBR writes it, e.g. 18%
  rate_value REAL,                            -- 18
  mock_down INTEGER NOT NULL DEFAULT 0,       -- mock mode only: pretend FBR cannot be reached (to see invoices wait and retry)
  pos_fee INTEGER NOT NULL DEFAULT 0,         -- whole rupees added as a line to every till sale while FBR is on (set in the Console)
  updated_at TEXT NOT NULL
);

-- A business that holds an NTN. One owner with many branches has one; separate legal entities have one each.
CREATE TABLE IF NOT EXISTS fbr_profiles (
  id TEXT PRIMARY KEY,
  token_key TEXT NOT NULL UNIQUE,             -- A-Z 0-9; names the token settings of a non-default business
  business_name TEXT NOT NULL,
  ntn TEXT NOT NULL,                          -- 7 digits (NTN) or 13 digits (CNIC)
  strn TEXT,
  province TEXT NOT NULL,
  address TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS branch_fbr (
  branch_id TEXT PRIMARY KEY REFERENCES branches(id) ON DELETE CASCADE,
  profile_id TEXT REFERENCES fbr_profiles(id),  -- NULL = the store's default business
  pos_id TEXT                                   -- the outlet's point-of-sale registration number
);

CREATE TABLE IF NOT EXISTS product_tax (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  hs_code TEXT,
  uom TEXT,
  sale_type TEXT,
  rate TEXT,
  rate_value REAL,
  sro_schedule TEXT,
  sro_item_serial TEXT,
  fixed_value INTEGER                           -- fixed / retail price for the tax, when the item is taxed on that
);

-- Every invoice and credit note sent (or waiting to be sent) to FBR. This is also the retry queue.
CREATE TABLE IF NOT EXISTS fbr_invoices (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                          -- sale | note
  ref_id TEXT NOT NULL,                        -- the order id (sale) or the refund id (note)
  order_id TEXT NOT NULL,
  branch_id TEXT,
  profile_id TEXT,
  env TEXT NOT NULL,                           -- mock | sandbox | production, at the time it was sent
  status TEXT NOT NULL,                        -- pending | sending | posted | rejected
  attempts INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT,
  locked_until TEXT,
  invoice_number TEXT,                         -- the FBR number, once posted
  ref_invoice_number TEXT,                     -- credit notes: the number of the invoice being credited
  posted_at TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  tax INTEGER NOT NULL DEFAULT 0,
  request TEXT,                                -- JSON as sent
  response TEXT,                               -- JSON as received
  meta TEXT,                                   -- JSON: per line tax details, so a credit note can repeat them
  error_code TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_fbr_inv_ref ON fbr_invoices (kind, ref_id);
CREATE INDEX IF NOT EXISTS idx_fbr_inv_status ON fbr_invoices (status, next_try_at);
CREATE INDEX IF NOT EXISTS idx_fbr_inv_order ON fbr_invoices (order_id);

-- Sandbox scenarios: which have passed, and what to send for each (HS codes must fit the sale type, so they can be changed).
CREATE TABLE IF NOT EXISTS fbr_scenarios (
  profile_id TEXT NOT NULL,
  scenario_id TEXT NOT NULL,
  hs_code TEXT,
  uom TEXT,
  rate TEXT,
  sale_type TEXT,
  status TEXT NOT NULL DEFAULT 'todo',         -- todo | passed | failed
  invoice_number TEXT,
  error TEXT,
  at TEXT,
  PRIMARY KEY (profile_id, scenario_id)
);

-- ---- Loyalty points --------------------------------------------------------------------------------------------------------
-- Rules the owner sets in Admin -> Loyalty (one row, id = 1). No row = points are off.
CREATE TABLE IF NOT EXISTS store_loyalty (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  earn_spend INTEGER NOT NULL DEFAULT 100,      -- 1 point for every this many rupees paid for goods (delivery and fees do not earn)
  redeem_points INTEGER NOT NULL DEFAULT 100,   -- this many points ...
  redeem_value INTEGER NOT NULL DEFAULT 50,     -- ... are worth this many rupees off
  min_redeem INTEGER NOT NULL DEFAULT 100,      -- fewest points that can be used at once
  max_pct INTEGER NOT NULL DEFAULT 50,          -- most of the bill (in %) that points can pay for
  expire_months INTEGER NOT NULL DEFAULT 0,     -- balance expires after this many months without earning or using points (0 = never)
  updated_at TEXT NOT NULL
);

-- Whoever holds points: a website account, a customer registered at the till by phone number, or both (same phone number).
CREATE TABLE IF NOT EXISTS loyalty_members (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE,                            -- digits only, Pakistan numbers as 03XXXXXXXXX
  name TEXT NOT NULL,
  user_id TEXT UNIQUE,
  balance INTEGER NOT NULL DEFAULT 0,
  last_activity TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Every change of a balance, newest last. Points are never edited, only added to this list.
CREATE TABLE IF NOT EXISTS loyalty_ledger (
  id TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES loyalty_members(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,                           -- earn | redeem | undo_earn | undo_redeem | expire | adjust
  points INTEGER NOT NULL,                      -- signed
  order_id TEXT,
  note TEXT,
  by_name TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_loyalty_ledger_member ON loyalty_ledger (member_id, created_at);

-- What points did on one order, so a cancel or refund can take back exactly its share.
CREATE TABLE IF NOT EXISTS loyalty_orders (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  base INTEGER NOT NULL,                        -- rupees paid for goods (after every discount, without delivery and fees)
  earned INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0,          -- rupees taken off by the points used
  undone_earned INTEGER NOT NULL DEFAULT 0,
  undone_used INTEGER NOT NULL DEFAULT 0
);

-- Couriers (PostEx, TCS, Leopards). The admin sets up any of the three; each row is one courier.
-- credentials is JSON and is never sent back to the browser (only "is it set"). mode: mock (built-in test courier) | test | live.
CREATE TABLE IF NOT EXISTS store_couriers (
  courier TEXT PRIMARY KEY,                    -- postex | tcs | leopards
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'mock',
  credentials TEXT NOT NULL DEFAULT '{}',
  settings TEXT NOT NULL DEFAULT '{}',         -- pickup address / origin city / default weight / api address override
  is_default INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- One booking with a courier. A new booking after a cancel or a return is a new row; only the latest not-cancelled one is "active".
CREATE TABLE IF NOT EXISTS order_shipments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  courier TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'live',
  tracking_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked',       -- booked | picked_up | in_transit | out_for_delivery | delivery_failed | delivered | returning | returned | cancelled
  raw_status TEXT NOT NULL DEFAULT '',         -- the courier's own words
  cod_amount INTEGER NOT NULL DEFAULT 0,       -- rupees the courier collects at the door (0 = prepaid)
  cod_status TEXT NOT NULL DEFAULT 'none',     -- none | pending | collected (at the door) | settled (the courier paid the shop) | not_collected
  label_url TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  weight_grams INTEGER NOT NULL DEFAULT 0,
  pieces INTEGER NOT NULL DEFAULT 1,
  rto_state TEXT NOT NULL DEFAULT 'none',      -- none | coming_back | back_at_courier | received (the shop has the parcel again)
  fail_reason TEXT NOT NULL DEFAULT '',
  booked_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  delivered_at TEXT,
  returned_at TEXT,
  settled_at TEXT,
  synced_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_shipments_order ON order_shipments (order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON order_shipments (status, synced_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipments_track ON order_shipments (courier, tracking_number);

CREATE TABLE IF NOT EXISTS order_shipment_events (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES order_shipments(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  raw_status TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipment_events ON order_shipment_events (shipment_id, at);

-- Bank transfer: the shopper's payment proof (a private file in R2) and the admin's decision.
CREATE TABLE IF NOT EXISTS order_payment_proofs (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL,                    -- private object in R2 (never served by /api/media)
  file_type TEXT NOT NULL,
  reference TEXT,                            -- transaction id / sender name the shopper typed
  amount INTEGER,                            -- whole rupees the shopper says they sent
  status TEXT NOT NULL DEFAULT 'submitted',  -- submitted | accepted | rejected
  reject_reason TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_proof_order ON order_payment_proofs (order_id, created_at);
-- A row here = the order is paid.
CREATE TABLE IF NOT EXISTS order_payments (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  via TEXT NOT NULL,                         -- proof | manual | cod
  amount INTEGER NOT NULL,
  note TEXT,
  by_user TEXT,
  paid_at TEXT NOT NULL
);
