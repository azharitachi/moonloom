-- A product that has been ordered is archived, not deleted: it leaves the shop and the lists but keeps its history.
-- NULL = a normal product; a date = archived on that day (it is always hidden too).
ALTER TABLE products ADD COLUMN archived_at TEXT;
