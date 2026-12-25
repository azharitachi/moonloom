// Decides whether a product matches the filters a shopper picked.
export const isOpen = (sel) =>
  !sel.q &&
  !sel.sale &&
  !sel.deal &&
  !sel.category.length &&
  !sel.size.length &&
  !sel.color.length &&
  sel.minPrice === null &&
  sel.maxPrice === null &&
  Object.values(sel.custom).every((value) => !value.length);

// Does product `p` satisfy the selection? `skip` ignores one filter so facet
// counts can answer "how many would I get if I picked this option?".
export function matches(product, sel, skip = null) {
  if (sel.q && skip !== 'q' && !product.searchText.includes(sel.q)) return false;
  if (sel.sale && !(product.compare_at_price > product.price)) return false;
  if (sel.deal && !(product.deal_ids || []).includes(sel.deal)) return false;

  if (skip !== 'category' && sel.category.length && !sel.category.includes(product.category_slug))
    return false;

  if (skip !== 'price') {
    if (product.price === null && (sel.minPrice !== null || sel.maxPrice !== null)) return false; // price not announced yet
    if (sel.minPrice !== null && product.price < sel.minPrice) return false;
    if (sel.maxPrice !== null && product.price > sel.maxPrice) return false;
  }

  // size + color are checked against the same in-stock variant
  const sizes = skip === 'size' ? [] : sel.size;
  const colors = skip === 'color' ? [] : sel.color;
  if (sizes.length || colors.length) {
    const ok = product.variants.some(
      (variant) =>
        variant.stock > 0 &&
        (!sizes.length || sizes.includes(variant.size.toLowerCase())) &&
        (!colors.length || colors.includes(variant.color.toLowerCase())),
    );
    if (!ok) return false;
  }

  for (const [slug, wanted] of Object.entries(sel.custom)) {
    if (skip === slug || !wanted.length) continue;
    const has = product.values[slug];
    if (!has || !wanted.some((item) => has.has(item))) return false;
  }
  return true;
}
