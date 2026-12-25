-- 0015_reviews: shopper reviews (a star rating and a comment) on products.
-- A signed-in shopper's name comes from the account; a guest types one. "client" says who wrote it ("u:<user id>" or "ip:<address>"), so the limits can be counted.
CREATE TABLE IF NOT EXISTS product_reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id TEXT,                                 -- NULL = a guest
  author TEXT NOT NULL,
  rating INTEGER NOT NULL,                      -- 1 to 5
  comment TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,          -- 1 = the signed-in shopper has bought this product
  hidden INTEGER NOT NULL DEFAULT 0,            -- 1 = the admin hid it: not shown and not counted
  client TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON product_reviews (product_id, hidden, created_at);
CREATE INDEX IF NOT EXISTS idx_reviews_client ON product_reviews (client, created_at);
