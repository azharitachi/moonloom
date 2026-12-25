-- 0014_team: staff logins for the admin area, with their own permissions.
-- store_team is switched on by the service owner (Console / CLI), like the till. team_members holds one row per staff login (users.role = 'staff').
CREATE TABLE IF NOT EXISTS store_team (
  id INTEGER PRIMARY KEY,
  team_enabled INTEGER NOT NULL DEFAULT 0,
  max_staff INTEGER NOT NULL DEFAULT 0,       -- 0 = no limit
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS team_members (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  permissions TEXT NOT NULL DEFAULT '[]',     -- JSON list such as ["orders.view", "products.edit_prices"]
  revoked_at TEXT,                            -- set = this person can no longer sign in or use the admin
  invited_at TEXT NOT NULL,
  accepted_at TEXT                            -- set when the person chose their password
);
