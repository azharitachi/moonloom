-- Every try to make a free account, good or bad, so bots can be told apart from people (Console → Sign-ups).
CREATE TABLE IF NOT EXISTS signup_attempts (
  id TEXT PRIMARY KEY,
  at TEXT NOT NULL,
  email TEXT NOT NULL,
  ip TEXT NOT NULL,
  country TEXT NOT NULL,
  network TEXT NOT NULL,
  agent TEXT NOT NULL,
  verdict TEXT NOT NULL,
  detail TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signup_attempts_at ON signup_attempts (at);
