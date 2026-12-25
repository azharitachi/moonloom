-- One-time sign-in codes. The Console writes a row here when someone from the service provider opens the store's admin; the
-- store swaps the code for a login once (within two minutes) and marks it used. Only a hash of the code is kept.
CREATE TABLE IF NOT EXISTS impersonation_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  by_label TEXT NOT NULL,                  -- who asked, as the store will show it ("Support: Sana")
  expires_at TEXT NOT NULL,
  used_at TEXT
);
