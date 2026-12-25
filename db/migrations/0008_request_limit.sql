-- A daily cap on shopper traffic, set per store by the person who sells the service (the Console). 0 = no cap.
-- Read-only for the app: nobody with the admin login can raise it.
CREATE TABLE IF NOT EXISTS store_request_limit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  max_per_day INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
-- How many shopper requests the store served on each (Pakistan) day. The app adds to it in small batches.
CREATE TABLE IF NOT EXISTS request_counts (
  day TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);
