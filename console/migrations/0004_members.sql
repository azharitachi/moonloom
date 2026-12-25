-- People who made their own free account on the sign-in page (not partners added by the owner): they may only make and see their own store.
CREATE TABLE IF NOT EXISTS members (
  email TEXT PRIMARY KEY,
  hash TEXT NOT NULL,
  created TEXT NOT NULL
);
