-- How many variants (sizes, colours...) one product may have in this store, set by whoever sells the service. 0 = the usual maximum.
ALTER TABLE store_limits ADD COLUMN max_variants INTEGER NOT NULL DEFAULT 0;
