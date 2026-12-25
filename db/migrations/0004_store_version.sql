-- One counter that goes up after every change made through the API. The server keeps its catalog in memory
-- and reuses it while this number is unchanged, so shoppers are not charged a full catalog load per page.
CREATE TABLE IF NOT EXISTS store_version (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  n INTEGER NOT NULL DEFAULT 0
);
INSERT INTO store_version (id, n) VALUES (1, 0) ON CONFLICT (id) DO NOTHING;

-- Lookups the storefront and the admin lists use on every page.
CREATE INDEX IF NOT EXISTS idx_products_active ON products (is_active, category_id);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders (created_at);
