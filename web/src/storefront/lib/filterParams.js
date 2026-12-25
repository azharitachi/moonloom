// Pure helpers for reading/updating the shop URL query (?category=a,b&size=M&minPrice=500).
// Every filter uses its slug as the query key; these names are not filters:
export const RESERVED = [
  'q',
  'sort',
  'page',
  'limit',
  'minPrice',
  'maxPrice',
  'sale',
  'deal',
  'preview',
];

export const listOf = (params, slug) => (params.get(slug) || '').split(',').filter(Boolean);
const same = (text, content) => text.toLowerCase() === content.toLowerCase();

const clone = (params) => {
  const next = new URLSearchParams(params);
  next.delete('page'); // any filter change goes back to page 1
  return next;
};

export function toggleValue(params, slug, value) {
  const next = clone(params);
  const current = listOf(next, slug);
  const updated = current.some((item) => same(item, value))
    ? current.filter((item) => !same(item, value))
    : [...current, value];
  if (updated.length) next.set(slug, updated.join(','));
  else next.delete(slug);
  return next;
}

export function setSingle(params, slug, value) {
  const next = clone(params);
  if (value) next.set(slug, value);
  else next.delete(slug);
  return next;
}

export function setPrice(params, min, max) {
  const next = clone(params);
  min ? next.set('minPrice', String(min)) : next.delete('minPrice');
  max ? next.set('maxPrice', String(max)) : next.delete('maxPrice');
  return next;
}

export function clearFilter(params, slug) {
  const next = clone(params);
  if (slug === 'price') {
    next.delete('minPrice');
    next.delete('maxPrice');
  } else next.delete(slug);
  return next;
}

// Removes every filter but keeps the search text and sort order.
export function clearAll(params) {
  const next = new URLSearchParams();
  if (params.get('q')) next.set('q', params.get('q'));
  if (params.get('sort')) next.set('sort', params.get('sort'));
  return next;
}

export const filterKeys = (params) =>
  [...new Set([...params.keys()])].filter((item) => !RESERVED.includes(item));

export function activeCount(params) {
  let number = filterKeys(params).reduce((sum, item) => sum + listOf(params, item).length, 0);
  if (params.get('minPrice') || params.get('maxPrice')) number += 1;
  if (params.get('sale') === '1') number += 1;
  if (params.get('deal')) number += 1;
  return number;
}
