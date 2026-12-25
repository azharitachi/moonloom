-- 0012_inbox_auto_reply: the store's own wording for the automatic first reply in Messages (one per topic; empty = use the built-in text).
ALTER TABLE store_inbox ADD COLUMN auto_order TEXT NOT NULL DEFAULT '';
ALTER TABLE store_inbox ADD COLUMN auto_product TEXT NOT NULL DEFAULT '';
ALTER TABLE store_inbox ADD COLUMN auto_other TEXT NOT NULL DEFAULT '';
