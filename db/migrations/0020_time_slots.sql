-- Time slots: the shop can let shoppers choose a day and a time window for delivery or pickup (groceries, flowers, cakes...).
-- Off until the store turns it on. `windows` is a list of { day (0 = Sunday ... 6), start ("09:00"), end ("11:00"), capacity (0 = no limit) }.
CREATE TABLE IF NOT EXISTS store_slots (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  required INTEGER NOT NULL DEFAULT 1,          -- 1 = every order must choose a slot
  lead_minutes INTEGER NOT NULL DEFAULT 120,    -- the earliest a shopper can book: this long from now
  days_ahead INTEGER NOT NULL DEFAULT 7,        -- how many days (counting today) the shopper can choose from
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  windows TEXT NOT NULL DEFAULT '[]',
  closed TEXT NOT NULL DEFAULT '[]',            -- days with no slots at all, "2026-12-25"
  updated_at TEXT NOT NULL
);

-- The slot an order was booked into. The times are copied here so old orders stay readable if the weekly pattern changes.
CREATE TABLE IF NOT EXISTS order_slots (
  order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                            -- "2026-12-10"
  starts_at TEXT NOT NULL,                      -- "09:00"
  ends_at TEXT NOT NULL                         -- "11:00"
);
CREATE INDEX IF NOT EXISTS idx_order_slots_when ON order_slots(day, starts_at);
