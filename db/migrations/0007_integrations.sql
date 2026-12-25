-- Two integrations a store can have, switched by the service owner when the store is set up:
--  * couriers: on = the shop books parcels through PostEx / TCS / Leopards (couriers_allowed lists which ones, '' = all);
--              off = manual: staff pick a courier from the Pakistan list, type the tracking id and move the status by hand.
--  * payments: on = the admin can connect PayPro and shoppers can pay online (card, JazzCash, EasyPaisa, bank transfer).
-- Stores that already had a courier account set up keep couriers on, so nothing changes for them.
CREATE TABLE IF NOT EXISTS store_integrations (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  couriers_enabled INTEGER NOT NULL DEFAULT 0,
  couriers_allowed TEXT NOT NULL DEFAULT '',
  payments_enabled INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
INSERT INTO store_integrations (id, couriers_enabled, couriers_allowed, payments_enabled, updated_at)
SELECT 1, CASE WHEN EXISTS (SELECT 1 FROM store_couriers WHERE enabled = 1) THEN 1 ELSE 0 END, '', 0, '1970-01-01T00:00:00.000Z'
WHERE NOT EXISTS (SELECT 1 FROM store_integrations WHERE id = 1);

-- The admin's PayPro account for this store. The secret is never sent back to the browser.
CREATE TABLE IF NOT EXISTS store_payment_gateway (
  provider TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'test',
  credentials TEXT NOT NULL DEFAULT '{}',
  settings TEXT NOT NULL DEFAULT '{}',
  ipn_secret TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

-- One row per online payment attempt of an order.
CREATE TABLE IF NOT EXISTS gateway_payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_ref TEXT,
  pay_url TEXT,
  amount INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'created',
  channel TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gateway_payments_order ON gateway_payments (order_id);
