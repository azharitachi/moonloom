-- Sales tax: none, federal (goods) or provincial (services, by province). One row per store.
CREATE TABLE IF NOT EXISTS store_tax (
  id INTEGER PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'none',              -- none | federal | provincial
  province TEXT,                                  -- punjab | sindh | kpk | balochistan | ict (provincial only)
  rate REAL NOT NULL DEFAULT 0,                   -- percent, e.g. 16
  prices_include_tax INTEGER NOT NULL DEFAULT 1,  -- 1 = shelf prices already contain the tax
  tax_shipping INTEGER NOT NULL DEFAULT 0,        -- 1 = the delivery charge is taxed too
  registration_no TEXT,                           -- NTN / provincial registration shown on receipts
  business_name TEXT,
  updated_at TEXT NOT NULL
);

-- A product can carry its own rate (0 = exempt); empty means the store rate.
ALTER TABLE products ADD COLUMN tax_rate REAL;

-- What each order was charged, frozen at the time of sale.
ALTER TABLE orders ADD COLUMN tax REAL NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN tax_note TEXT;
ALTER TABLE orders ADD COLUMN tax_included INTEGER NOT NULL DEFAULT 1;
ALTER TABLE order_items ADD COLUMN tax_rate REAL;
