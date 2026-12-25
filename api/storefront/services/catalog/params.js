// Reads the shopper's filter choices from the web address.
const list = (value) =>
  value
    ? String(value)
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean)
    : [];
const num = (value) =>
  value === undefined || value === '' || Number.isNaN(Number(value)) ? null : Number(value);

// Turns ?category=a,b&size=M&brand=nidra&minPrice=1000 into a selection object.
// Custom filters use their own slug as the query key.
export function parseSelection(query, filters) {
  const custom = {};
  for (const filter of filters)
    if (filter.type === 'custom' || filter.type === 'option')
      custom[filter.slug] = list(query[filter.slug]);
  return {
    q: (query.q || '').trim().toLowerCase(),
    sale: query.sale === '1',
    deal: query.deal || '',
    category: list(query.category),
    size: list(query.size),
    color: list(query.color),
    custom,
    minPrice: num(query.minPrice),
    maxPrice: num(query.maxPrice),
  };
}
