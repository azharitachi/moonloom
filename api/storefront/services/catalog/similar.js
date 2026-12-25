// "Similar products": ranked by what the products are, not by who looked at them (that is "also viewed").
// A product is similar when it shares the category, the same filter values (colour, material, brand, any custom filter),
// a similar price and similar words in its name. Pure functions over the catalog, so they are cheap to test.
const STOP = new Set(['the', 'and', 'for', 'with', 'pcs', 'set', 'new', 'of', 'in', 'a', 'an']);
const object = {
  category: 4,
  value: 1.5,
  valueCap: 6,
  price: 2,
  name: 3,
  inStock: 0.5,
  soldOut: -1,
  upcoming: -1,
};

export const tokens = (name) =>
  new Set(
    String(name || '')
      .toLowerCase()
      .split(/[^a-z0-9؀-ۿ]+/)
      .filter((part) => part.length > 2 && !STOP.has(part)),
  );

const shared = (base, other) => {
  let count = 0;
  for (const value of Object.keys(base.values || {}))
    for (const item of base.values[value]) if (other.values?.[value]?.has(item)) count += 1;
  return count;
};
const inStock = (product) =>
  !product.upcoming && product.variants.some((variant) => variant.stock > 0);

// Why two products are related, and how strongly. `relevant` is false when only price is close: that alone is not similarity.
export function score(base, other, baseTokens = tokens(base.name)) {
  const sameCategory = base.category_slug === other.category_slug;
  const common = shared(base, other);
  const ot = tokens(other.name);
  let inter = 0;
  for (const baseToken of baseTokens) if (ot.has(baseToken)) inter += 1;
  const union = baseTokens.size + ot.size - inter;
  const words = union ? inter / union : 0;
  const relevant = sameCategory || common > 0 || inter > 0;
  let text =
    (sameCategory ? object.category : 0) +
    Math.min(common * object.value, object.valueCap) +
    words * object.name;
  if (base.price != null && other.price != null) {
    const hi = Math.max(base.price, other.price) || 1;
    text += object.price * Math.max(0, 1 - Math.abs(base.price - other.price) / hi);
  }
  text += other.upcoming ? object.upcoming : inStock(other) ? object.inStock : object.soldOut;
  return { score: text, relevant };
}

export function rankSimilar(products, baseId, limit = 8) {
  const base = products.find((product) => product.id === baseId);
  if (!base) return [];
  const bt = tokens(base.name);
  return products
    .filter((product) => product.id !== base.id)
    .map((product) => ({ p: product, tier: inStock(product) ? 0 : 1, ...score(base, product, bt) }))
    .filter((item) => item.relevant)
    .sort(
      // what can be bought now comes first, whatever its score; then the best match
      (left, right) =>
        left.tier - right.tier ||
        right.score - left.score ||
        Number(right.p.is_featured) - Number(left.p.is_featured) ||
        right.p.created_at.localeCompare(left.p.created_at) ||
        left.p.id.localeCompare(right.p.id),
    )
    .slice(0, limit)
    .map((item) => item.p);
}
