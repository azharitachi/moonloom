-- 0019_marketing: ads the service runs for the store (Facebook, Instagram, TikTok). The owner asks, the service invoices, runs the campaign and reports back here.
CREATE TABLE IF NOT EXISTS marketing_requests (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL,            -- requested | invoiced | paid | running | finished | cancelled
  goal TEXT NOT NULL,              -- sales | offer | new
  target_kind TEXT NOT NULL,       -- store | product | promotion
  target_id TEXT,
  target_name TEXT NOT NULL,
  platforms TEXT NOT NULL,         -- facebook,instagram,tiktok (some or all)
  budget INTEGER NOT NULL,         -- the ad money
  fee INTEGER NOT NULL,            -- the service fee, worked out when asked
  days INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  invoice_no TEXT NOT NULL DEFAULT '',
  paid_at TEXT,
  started_at TEXT,
  finished_at TEXT,
  results TEXT NOT NULL DEFAULT '' -- JSON written by the service when the campaign ends
);
CREATE INDEX IF NOT EXISTS idx_marketing_requests_status ON marketing_requests (status);
