-- Who did what: one row for every change a signed-in staff member makes (owner, branch and warehouse managers, cashiers,
-- pharmacists), and for every staff sign-in. The owner reads it under Admin -> Activity. Passwords, tokens and keys are never kept.
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  user_id TEXT,
  user_email TEXT,
  role TEXT,
  method TEXT,
  path TEXT,
  status INTEGER,
  entity TEXT,
  entity_id TEXT,
  summary TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log (user_email, at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log (entity, at);
