// cost: keep the seller's purchase price (admin screens only). Shoppers never get it.
// Rows come from a query that LEFT JOINs product_launch (launch_flag is NULL for a normal product).
export function mapProduct(row, { cost = false } = {}) {
  if (!row) return null;
  let images = [];
  try {
    images = JSON.parse(row.images || '[]');
  } catch {
    images = [];
  }
  const {
    cost_price: costPrice,
    rx_flag: rxFlag,
    launch_flag: flag,
    launch_at: launchAt,
    launch_price_tba: tba,
    launch_teaser: teaser,
    ...rest
  } = row;
  return {
    ...rest,
    ...(cost ? { cost_price: costPrice ?? null } : {}),
    images,
    rx_required: !!rxFlag,
    is_active: !!row.is_active,
    archived_at: row.archived_at || null,
    is_featured: !!row.is_featured,
    price_on_request: !!row.price_on_request,
    launch:
      flag == null
        ? null
        : {
            launch_at: launchAt || null,
            price_tba: Number(tba) || 0,
            teaser: teaser == null ? 1 : Number(teaser),
          },
  };
}
