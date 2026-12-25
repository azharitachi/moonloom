-- WhatsApp order messages. The service provider switches the feature on (Console); the store buys credits and chooses which messages to send.
-- One credit = one WhatsApp message sent to a shopper. Credits never expire: what is left at the end of a month carries over.
CREATE TABLE IF NOT EXISTS store_whatsapp (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,           -- switched on by the service provider
  events TEXT NOT NULL DEFAULT '{}',            -- which messages the store sends: { order_confirmed: true, order_shipped: true, order_delivered: true }
  updated_at TEXT NOT NULL
);

-- Every change of the balance. The balance is the sum of `credits`. kind: topup | use | refund | adjust
CREATE TABLE IF NOT EXISTS whatsapp_credits (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  credits INTEGER NOT NULL,                     -- + adds credits, - uses them
  note TEXT,
  paid REAL,                                    -- money the store paid for a top-up
  ref TEXT,                                     -- the message a use or refund belongs to
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wa_credits_when ON whatsapp_credits(created_at);

-- Every message the shop tried to send. status: sent | delivered | read | failed | skipped
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id TEXT PRIMARY KEY,
  order_id TEXT,
  kind TEXT NOT NULL,                           -- the template: order_confirmed, order_shipped, order_ready, order_delivered, test
  to_phone TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  wa_id TEXT,                                   -- WhatsApp's id for the message, used to match delivery reports
  credits INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wa_messages_order ON whatsapp_messages(order_id, kind);
CREATE INDEX IF NOT EXISTS idx_wa_messages_wa ON whatsapp_messages(wa_id);
CREATE INDEX IF NOT EXISTS idx_wa_messages_when ON whatsapp_messages(created_at);

-- Whether the shopper ticked "Send me order updates on WhatsApp" at checkout.
CREATE TABLE IF NOT EXISTS order_whatsapp (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  optin INTEGER NOT NULL DEFAULT 0
);
