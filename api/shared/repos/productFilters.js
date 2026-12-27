// Builds the WHERE / ORDER BY parts of the product list query.
const ORDERS = {
  newest: 'p.created_at DESC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  name: 'p.name ASC',
};

// Admin quick filters. "In stock" is the sum over every variant, the same number the list shows.
const STOCK =
  '(SELECT COALESCE(SUM(v.stock), 0) FROM product_variants v WHERE v.product_id = p.id)';
export const QUICK = {
  visible: 'p.is_active = 1',
  hidden: 'p.is_active = 0 AND p.archived_at IS NULL',
  out: `${STOCK} <= 0`,
  low: `${STOCK} > 0 AND ${STOCK} <= 3`,
  sale: 'p.compare_at_price IS NOT NULL AND p.compare_at_price > p.price',
  featured: 'p.is_featured = 1',
  archived: 'p.archived_at IS NOT NULL',
};

export function buildWhere(filters) {
  const where = [];
  const params = [];
  if (filters.activeOnly) where.push('p.is_active = 1 AND c.is_active = 1');
  if (filters.category) {
    where.push('c.slug = ?');
    params.push(filters.category);
  }
  if (filters.featured) where.push('p.is_featured = 1');
  if (filters.quick && QUICK[filters.quick]) where.push(QUICK[filters.quick]); // the admin's quick filters (unknown names are ignored)
  if (filters.quick !== 'archived') where.push('p.archived_at IS NULL'); // archived products are only seen in their own view
  if (filters.q) {
    const like = `%${filters.q.toLowerCase()}%`;
    if (filters.activeOnly) {
      where.push("(LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.description, '')) LIKE ?)");
      params.push(like, like);
    } else {
      // the admin can also find a product by what is printed on the pack: SKU or barcode
      where.push(
        "(LOWER(p.name) LIKE ? OR LOWER(COALESCE(p.description, '')) LIKE ? OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND (LOWER(COALESCE(v.sku, '')) LIKE ? OR EXISTS (SELECT 1 FROM variant_barcodes b WHERE b.variant_id = v.id AND LOWER(b.barcode) = ?))))",
      );
      params.push(like, like, like, filters.q.trim().toLowerCase());
    }
  }
  if (filters.minPrice != null) {
    where.push('p.price >= ?');
    params.push(filters.minPrice);
  }
  if (filters.maxPrice != null) {
    where.push('p.price <= ?');
    params.push(filters.maxPrice);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export const buildOrder = (sort) => ORDERS[sort] || ORDERS.newest;
