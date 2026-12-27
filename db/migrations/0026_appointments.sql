-- 0026_appointments: booking a time with a person or a place (salon stylists, car wash bays, clinics, ...).
-- The service provider switches the feature on (Console); the store sets up services, providers, hours and rules itself.
-- A "service" is an ordinary product that is marked bookable. A booking is an ordinary order (so payments, invoices, reports and
-- messages all work) with one appointment attached.
CREATE TABLE IF NOT EXISTS store_appointments (
  id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,           -- switched on by the service provider
  provider_word TEXT NOT NULL DEFAULT 'Stylist', -- what a provider is called in the shop: Stylist, Bay, Doctor, ...
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  step_minutes INTEGER NOT NULL DEFAULT 30,      -- start times are offered every this many minutes
  lead_minutes INTEGER NOT NULL DEFAULT 120,     -- the earliest a shopper can book, counted from now
  days_ahead INTEGER NOT NULL DEFAULT 30,        -- how far ahead shoppers can book
  cancel_hours INTEGER NOT NULL DEFAULT 4,       -- shoppers may cancel or change free of charge until this long before
  late_fee_percent INTEGER NOT NULL DEFAULT 0,   -- share of the price due when cancelled later than that
  no_show_fee_percent INTEGER NOT NULL DEFAULT 0, -- share of the price due when the customer does not come
  remind_email INTEGER NOT NULL DEFAULT 0,       -- reminders: by email and / or WhatsApp
  remind_whatsapp INTEGER NOT NULL DEFAULT 0,
  remind_hours INTEGER NOT NULL DEFAULT 24,      -- how long before the appointment the reminder goes out
  services_only INTEGER NOT NULL DEFAULT 0,      -- the shop shows only bookings: no cart, catalogue or search
  place_note TEXT,                               -- "Find us at ...", shown on the confirmation
  updated_at TEXT NOT NULL
);

-- Which products can be booked, and how long they take.
CREATE TABLE IF NOT EXISTS bookable_services (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  updated_at TEXT NOT NULL
);

-- The people (or places) that can be booked.
CREATE TABLE IF NOT EXISTS providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT,                                   -- "Senior stylist"
  bio TEXT,                                     -- why pick this one
  photo TEXT,
  specialities TEXT NOT NULL DEFAULT '[]',      -- JSON list: ["Bridal makeup", "Colour"]
  years INTEGER,                                -- years of experience
  languages TEXT,                               -- "Urdu, English"
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- Weekly working hours (a day can have more than one row: a split shift). weekday 0 = Sunday.
CREATE TABLE IF NOT EXISTS provider_hours (
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL,
  start_time TEXT NOT NULL,                     -- 'HH:MM'
  end_time TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_provider_hours ON provider_hours (provider_id, weekday);

-- Time that cannot be booked: leave, a break, a day off. One row per day.
CREATE TABLE IF NOT EXISTS provider_off (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  day TEXT NOT NULL,                            -- 'YYYY-MM-DD'
  start_time TEXT NOT NULL,                     -- 'HH:MM'; a whole day is 00:00 to 24:00
  end_time TEXT NOT NULL,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_provider_off ON provider_off (provider_id, day);

-- What each provider does, with their own price and time when they differ from the service's.
CREATE TABLE IF NOT EXISTS provider_services (
  provider_id TEXT NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price INTEGER,                                -- NULL = the product's price
  duration_minutes INTEGER,                     -- NULL = the service's time
  PRIMARY KEY (provider_id, product_id)
);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  service_name TEXT NOT NULL,                   -- copied at booking, so later edits do not change old appointments
  provider_name TEXT NOT NULL,
  day TEXT NOT NULL,                            -- 'YYYY-MM-DD' where the store is
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  price INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'booked',        -- booked | completed | no_show | cancelled
  cancelled_by TEXT,                            -- customer | store
  cancel_reason TEXT,
  cancelled_at TEXT,
  fee INTEGER NOT NULL DEFAULT 0,               -- late cancellation or no-show fee due
  note TEXT,                                    -- the customer's note, or the store's note on a booking it made
  source TEXT NOT NULL DEFAULT 'online',        -- online | store
  reminder_sent_at TEXT,
  status_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appointments_day ON appointments (day, start_time);
CREATE INDEX IF NOT EXISTS idx_appointments_provider ON appointments (provider_id, day);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments (status, day);

-- Every 5 minutes of a provider's day that an appointment holds. The key makes a double booking impossible: of two bookings
-- that want the same minutes, the second one fails as a whole.
CREATE TABLE IF NOT EXISTS appointment_cells (
  provider_id TEXT NOT NULL,
  day TEXT NOT NULL,
  cell INTEGER NOT NULL,                        -- minutes since midnight / 5
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  PRIMARY KEY (provider_id, day, cell)
);
CREATE INDEX IF NOT EXISTS idx_appointment_cells ON appointment_cells (appointment_id);
