-- A person who was just added, or whose password was just reset, must choose their own password at their next sign-in.
ALTER TABLE admins ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0;
