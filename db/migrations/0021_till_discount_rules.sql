-- The biggest discount the till may give on a bill, whoever approves it. 100 = no store-wide limit.
ALTER TABLE pos_settings ADD COLUMN max_discount_pct INTEGER NOT NULL DEFAULT 100;

-- Products with their own till discount limit. No row = the store-wide limit applies. max_pct 0 = never discounted at the till.
CREATE TABLE IF NOT EXISTS pos_product_discount (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  max_pct INTEGER NOT NULL DEFAULT 0
);
