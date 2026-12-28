// The small product "card" shown in lists, and the sort orders.
export const SORTERS = {
  recommended: (value, other) =>
    Number(other.is_featured) - Number(value.is_featured) ||
    other.created_at.localeCompare(value.created_at),
  newest: (value, other) => other.created_at.localeCompare(value.created_at),
  // products without an announced price go last in both directions
  price_asc: (value, other) => (value.price ?? Infinity) - (other.price ?? Infinity) || 0,
  price_desc: (value, other) =>
    (value.price === null) - (other.price === null) || (other.price ?? 0) - (value.price ?? 0),
  name: (value, other) => value.name.localeCompare(other.name),
  // best reviewed first; products nobody has reviewed yet come after the ones with good reviews
  top_rated: (value, other) =>
    (other.rating_score ?? 3) - (value.rating_score ?? 3) ||
    (other.review_count || 0) - (value.review_count || 0) ||
    SORTERS.recommended(value, other),
  most_reviewed: (value, other) =>
    (other.review_count || 0) - (value.review_count || 0) ||
    (other.rating_score ?? 3) - (value.rating_score ?? 3) ||
    SORTERS.recommended(value, other),
};

// Lightweight shape for product cards (no description, only in-stock colors).
export function toCard(product, colorSwatches) {
  const live = product.upcoming ? [] : product.variants; // nothing is in stock before launch
  const colors = [...new Set(live.filter((item) => item.stock > 0).map((item) => item.color))];
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    price: product.price,
    price_max: product.price_max,
    compare_at_price: product.compare_at_price,
    description: product.snippet,
    sizes: [
      ...new Set(
        live.filter((item) => item.stock > 0 && item.size !== 'Standard').map((item) => item.size),
      ),
    ].slice(0, 8),
    images: product.images.slice(0, 2),
    category_name: product.category_name,
    category_slug: product.category_slug,
    total_stock: product.upcoming
      ? 0
      : product.variants.reduce((total, variant) => total + variant.stock, 0),
    upcoming: !!product.upcoming,
    launch_at: product.launch_at || null,
    price_tba: !!product.price_tba,
    price_on_request: !!product.price_on_request,
    some_on_request: !!product.some_on_request,
    is_featured: product.is_featured,
    rating: product.rating || 0,
    review_count: product.review_count || 0,
    rx_required: !!product.rx_required,
    deal: product.deal,
    colors: colors
      .slice(0, 6)
      .map((name) => ({ name, swatch: colorSwatches.get(name.toLowerCase()) || null })),
  };
}

// colour name -> swatch, from the colour filter the admin configured
export const swatchMap = (filters) =>
  new Map(
    (filters.find((filter) => filter.type === 'color')?.values || []).map((value) => [
      value.label.toLowerCase(),
      value.swatch,
    ]),
  );
