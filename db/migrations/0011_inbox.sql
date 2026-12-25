-- 0011_inbox: messages between logged-in shoppers and the store's staff (an optional module the service owner switches on).
--  * store_inbox: the switch, and how many days a closed conversation is kept before it is deleted.
--  * inbox_threads: one conversation. status is 'open' or 'closed'; the two unread counters drive the badges on each side.
--  * inbox_messages: what was written, by the shopper ('customer') or by staff ('staff').
CREATE TABLE IF NOT EXISTS store_inbox (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  enabled INTEGER NOT NULL DEFAULT 0,
  retention_days INTEGER NOT NULL DEFAULT 30,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  order_number TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  last_from TEXT NOT NULL DEFAULT 'customer',
  last_message_at TEXT NOT NULL,
  staff_unread INTEGER NOT NULL DEFAULT 0,
  customer_unread INTEGER NOT NULL DEFAULT 0,
  closed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inbox_threads_user ON inbox_threads (user_id, last_message_at);
CREATE INDEX IF NOT EXISTS idx_inbox_threads_status ON inbox_threads (status, last_message_at);

CREATE TABLE IF NOT EXISTS inbox_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES inbox_threads(id) ON DELETE CASCADE,
  sender TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inbox_messages_thread ON inbox_messages (thread_id, created_at);
