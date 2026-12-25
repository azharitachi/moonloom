-- Once a store has branches, the number shown to shoppers and in the product list is what the active branches hold.
-- Stores that added their first branch without taking over the catalogue numbers kept the old ones (for example 100 on a
-- product no branch had in stock). This sets every variant to what its active branches really hold. Stores without branches are left alone.
UPDATE product_variants
SET stock = (
  SELECT COALESCE(SUM(s.stock), 0) FROM branch_stock s JOIN branches b ON b.id = s.branch_id
  WHERE s.variant_id = product_variants.id AND b.is_active = 1
)
WHERE EXISTS (SELECT 1 FROM branches);
