-- Restaurant stores. The service provider switches the store type on (Console). A restaurant sells a menu, not stock: an item is
-- available or not available (stock is kept at a fixed high number, or 0 when the kitchen has run out of it).
CREATE TABLE IF NOT EXISTS store_restaurant (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,       -- switched on by the service provider
  open INTEGER NOT NULL DEFAULT 1,          -- the kitchen is taking orders (the store switches this)
  prep_minutes INTEGER NOT NULL DEFAULT 30, -- "ready in about" shown to shoppers
  updated_at TEXT NOT NULL
);
