-- Provincial tax authority connectors (PRA Punjab, SRB Sindh, KPRA Khyber Pakhtunkhwa): the till sends every sale to the authority
-- and prints the invoice number and QR it returns. Which authority follows the store's tax province (store_tax).
CREATE TABLE IF NOT EXISTS store_authority (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'mock',          -- mock (built-in practice authority) | sandbox | production
  pct_code TEXT,                              -- PRA: 8-character PCT code used for items that have none of their own
  mock_down INTEGER NOT NULL DEFAULT 0,       -- practice authority pretends to be unreachable
  updated_at TEXT NOT NULL
);

-- The outlet credentials the authority issued. branch_id '' is the store's default; a branch with its own row uses that instead.
CREATE TABLE IF NOT EXISTS authority_pos (
  branch_id TEXT PRIMARY KEY,
  pos_id TEXT,                                -- POS ID / registration number
  username TEXT,                              -- SRB only
  secret_sandbox TEXT,                        -- token / key / password, encrypted
  secret_production TEXT,
  updated_at TEXT NOT NULL
);

-- One row per invoice or credit note sent. Also the retry queue: pending -> sending -> posted | rejected.
CREATE TABLE IF NOT EXISTS authority_invoices (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                         -- sale | note
  ref_id TEXT NOT NULL,                       -- the order id (sale) or the refund id (note)
  order_id TEXT NOT NULL,
  branch_id TEXT,
  authority TEXT NOT NULL,                    -- pra | sindh | kpk
  env TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT,
  locked_until TEXT,
  usin TEXT,                                  -- our own number for it, sent to the authority
  ref_usin TEXT,                              -- credit notes: the sale's number
  invoice_number TEXT,                        -- the authority's number
  qr_url TEXT,
  total REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  request TEXT,
  response TEXT,
  error_code TEXT,
  error TEXT,
  posted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_authority_invoices_ref ON authority_invoices (kind, ref_id);
CREATE INDEX IF NOT EXISTS idx_authority_invoices_status ON authority_invoices (status, next_try_at);
CREATE INDEX IF NOT EXISTS idx_authority_invoices_order ON authority_invoices (order_id);
