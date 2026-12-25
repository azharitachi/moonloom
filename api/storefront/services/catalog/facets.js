// Works out the filter counts (and price ranges) shown next to a product list.
import { isOpen, matches } from './matcher.js';

const SIZE_ORDER = ['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', '3xl', 'one size'];

// Orders options by the admin-defined value order, then a sensible default.
function orderOptions(options, configured, fallback) {
  const rank = new Map(configured.map((item, index) => [item.label.toLowerCase(), index]));
  return options.sort((left, right) => {
    const ra = rank.get(left.label.toLowerCase());
    const rb = rank.get(right.label.toLowerCase());
    if (ra !== undefined || rb !== undefined) return (ra ?? 999) - (rb ?? 999);
    return fallback(left, right);
  });
}

// size and color are derived from in-stock variants of the products still matching
function variantFacet(filter, pool, field, otherField, otherName) {
  const counts = new Map();
  for (const item of pool) {
    const seen = new Set();
    for (const variant of item.variants) {
      if (variant.stock <= 0) continue;
      // only count variants that also satisfy the *other* variant filter (size vs color)
      if (otherField.length && !otherField.includes(variant[otherName].toLowerCase())) continue;
      seen.add(variant[field]);
    }
    for (const label of seen) counts.set(label, (counts.get(label) || 0) + 1);
  }
  return shapeVariantFacet(filter, counts, field);
}

// counts: label -> number of products. Shared with the database version of the facets (indexSearch.js).
export function shapeVariantFacet(filter, counts, field) {
  const swatches = new Map(filter.values.map((value) => [value.label.toLowerCase(), value.swatch]));
  const options = [...counts].map(([label, count]) => ({
    value: label,
    label,
    count,
    swatch: swatches.get(label.toLowerCase()) || null,
  }));
  const fallback =
    field === 'size'
      ? (value, other) =>
          (SIZE_ORDER.indexOf(value.label.toLowerCase()) + 1 || 99) -
            (SIZE_ORDER.indexOf(other.label.toLowerCase()) + 1 || 99) ||
          value.label.localeCompare(other.label)
      : (value, other) => value.label.localeCompare(other.label);
  return { options: orderOptions(options, filter.values, fallback) };
}

// The cut points of the price ranges: the cheapest, the quarter points, the dearest. `at(i)` is the i-th price from the cheapest.
export function priceCuts(number, at) {
  if (number < 2) return null;
  const min = at(0);
  const max = at(number - 1);
  if (min === max) return null;
  const step = max - min > 5000 ? 500 : 100;
  const round = (item) => Math.round(item / step) * step;
  const cuts = [
    ...new Set([
      min,
      round(at(Math.floor(number * 0.25))),
      round(at(Math.floor(number * 0.5))),
      round(at(Math.floor(number * 0.75))),
      max,
    ]),
  ].sort((left, right) => left - right);
  return { min, max, cuts };
}

function priceFacet(pool) {
  const prices = pool
    .filter((item) => item.price !== null)
    .map((item) => item.price)
    .sort((left, right) => left - right);
  const currentPriceCuts = priceCuts(prices.length, (index) => prices[index]);
  if (!currentPriceCuts) return null;
  const { min, max, cuts } = currentPriceCuts;
  const buckets = [];
  for (let index = 0; index < cuts.length - 1; index++) {
    const lo = cuts[index];
    const hi = cuts[index + 1];
    const count = pool.filter((item) => item.price >= lo && item.price <= hi).length;
    if (count) buckets.push({ min: lo, max: hi, count });
  }
  return { min, max, buckets };
}

export function buildFacets(catalog, sel) {
  const open = isOpen(sel); // nothing picked: every product counts, no need to test them one by one
  const poolFor = (skip) =>
    open ? catalog.products : catalog.products.filter((product) => matches(product, sel, skip));
  const facets = [];

  for (const filter of catalog.filters) {
    let body = null;

    if (filter.type === 'category') {
      const pool = poolFor('category');
      const options = catalog.categories
        .map((category) => ({
          value: category.slug,
          label: category.name,
          count: pool.filter((item) => item.category_slug === category.slug).length,
        }))
        .filter((item) => item.count > 0 || sel.category.includes(item.value));
      body = { options };
    } else if (filter.type === 'price') {
      body = priceFacet(poolFor('price'));
    } else if (filter.type === 'size' || filter.type === 'color') {
      const otherName = filter.type === 'size' ? 'color' : 'size';
      body = variantFacet(filter, poolFor(filter.type), filter.type, sel[otherName], otherName);
    } else if (filter.type === 'custom' || filter.type === 'option') {
      const pool = poolFor(filter.slug);
      const options = filter.values
        .map((value) => ({
          value: value.slug,
          label: value.label,
          swatch: value.swatch,
          count: pool.filter((item) => item.values[filter.slug]?.has(value.slug)).length,
        }))
        .filter((item) => item.count > 0 || sel.custom[filter.slug]?.includes(item.value));
      body = { options };
    }

    const hasContent = body && (body.buckets ? body.buckets.length : body.options.length);
    if (hasContent) {
      facets.push({
        id: filter.id,
        slug: filter.slug,
        label: filter.label,
        type: filter.type,
        display: filter.display,
        collapsed: filter.collapsed,
        ...body,
      });
    }
  }
  return facets;
}
