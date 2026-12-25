-- The Moonloom Console's own database (separate from every store's database).
-- Everything the console keeps lives here: the list of stores, their settings and keys, invoices, partners who may sign in,
-- the stores' Cloudflare config files and a history of what the console did.
CREATE TABLE records (
  kind       TEXT NOT NULL,   -- customer | setting | invoice | billing | env | secret | file | status | cloud
  key        TEXT NOT NULL,
  data       TEXT NOT NULL,   -- JSON (or plain text for files and secrets)
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (kind, key)
);

CREATE TABLE admins (
  email TEXT PRIMARY KEY,
  hash  TEXT NOT NULL,
  added TEXT NOT NULL DEFAULT (date('now'))
);

CREATE TABLE jobs (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  status      TEXT NOT NULL,  -- done | failed
  started_at  TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  who         TEXT NOT NULL DEFAULT '',
  error       TEXT NOT NULL DEFAULT '',
  log         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX jobs_by_time ON jobs (finished_at DESC);
