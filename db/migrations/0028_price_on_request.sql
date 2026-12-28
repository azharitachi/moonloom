-- "Contact for price": a product (or one variant) that is shown without a price. Shoppers ask the store instead of buying it.
-- 0 = a normal price; 1 = no price, the shopper is asked to contact the store.
ALTER TABLE products ADD COLUMN price_on_request INTEGER NOT NULL DEFAULT 0;
ALTER TABLE product_variants ADD COLUMN price_on_request INTEGER NOT NULL DEFAULT 0;
