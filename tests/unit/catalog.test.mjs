// The storefront search keeps its answers and sorts once. This proves the quick way gives exactly the answer the plain way gives
// (filter every product, sort the result), and that answers are kept and dropped when they should be.
import assert from 'node:assert/strict';
import { forgetAll } from '../../api/shared/lib/memo.js';
import { matches } from '../../api/storefront/services/catalog/matcher.js';
import { parseSelection } from '../../api/storefront/services/catalog/params.js';
import {
  SORTERS,
  questionKey,
  runSearch,
  searchCatalog,
} from '../../api/storefront/services/catalog/search.js';

let count = 0;
const ok = (name, cond) => {
  assert.ok(cond, name);
  console.log('  ok', ++count, name);
};

// ---- a made-up catalog (a seeded random generator, so a failure can be repeated) ----
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (other) => other[Math.floor(rnd() * other.length)];
const CATS = ['shirts', 'shoes', 'bags', 'hats'];
const SIZES = ['S', 'M', 'L', 'Standard'];
const COLORS = ['Blue', 'Red', 'Green'];
const BRANDS = ['nidra', 'moon', 'zed'];
const products = Array.from({ length: 400 }, (_, index) => {
  const variants = Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, position) => ({
    id: `v${index}-${position}`,
    size: pick(SIZES),
    color: pick(COLORS),
    stock: rnd() < 0.3 ? 0 : 5,
    extra: {},
  }));
  const price = rnd() < 0.05 ? null : 500 + Math.floor(rnd() * 90) * 100;
  const brand = pick(BRANDS);
  return {
    id: `p${index}`,
    name: `${pick(['Cotton', 'Silk', 'Wool'])} ${pick(['top', 'cap', 'bag'])} ${index}`,
    slug: `p-${index}`,
    price,
    price_max: price,
    compare_at_price: rnd() < 0.2 && price ? price + 300 : null,
    is_featured: rnd() < 0.15,
    created_at: new Date(2026, 0, 1 + Math.floor(rnd() * 300)).toISOString(),
    category_slug: pick(CATS),
    category_name: 'x',
    upcoming: rnd() < 0.1,
    images: [],
    snippet: 'about this product',
    variants,
    values: { brand: new Set([brand]) },
    deal_ids: rnd() < 0.1 ? ['d1'] : [],
    deal: null,
    searchText: '',
  };
});
for (const product of products)
  product.searchText =
    `${product.name} ${product.category_slug} ${[...product.values.brand]}`.toLowerCase();
const catalog = {
  filters: [{ type: 'custom', slug: 'brand', values: [] }],
  categories: CATS.map((slug) => ({ slug, name: slug })),
  products,
  sortedCache: new Map(),
};

// ---- the plain way (what the shop did before) ----
const plain = (query) => {
  const sel = parseSelection(query, catalog.filters);
  const pool =
    query.availability === 'upcoming'
      ? products.filter((product) => product.upcoming)
      : query.availability === 'available'
        ? products.filter((product) => !product.upcoming)
        : products;
  return pool
    .filter((entry) => matches(entry, sel))
    .sort(SORTERS[query.sort] || SORTERS.recommended);
};

// ---- 1. the same answers ----
let compared = 0;
for (let index = 0; index < 300; index++) {
  const object = {};
  if (rnd() < 0.3) object.q = pick(['cotton', 'silk', 'bag', 'zed', '1', 'nothing-like-this']);
  if (rnd() < 0.3) object.category = pick(CATS) + (rnd() < 0.3 ? `,${pick(CATS)}` : '');
  if (rnd() < 0.3) object.size = pick(['s', 'm', 'l']);
  if (rnd() < 0.3) object.color = pick(['blue', 'red']);
  if (rnd() < 0.3) object.brand = pick(BRANDS);
  if (rnd() < 0.2) object.minPrice = String(500 + Math.floor(rnd() * 40) * 100);
  if (rnd() < 0.2) object.maxPrice = String(3000 + Math.floor(rnd() * 40) * 100);
  if (rnd() < 0.15) object.sale = '1';
  if (rnd() < 0.1) object.deal = 'd1';
  if (rnd() < 0.2) object.availability = pick(['upcoming', 'available']);
  if (rnd() < 0.7)
    object.sort = pick(['recommended', 'newest', 'price_asc', 'price_desc', 'name', 'nonsense']);
  if (rnd() < 0.3) object.page = String(1 + Math.floor(rnd() * 3));
  if (rnd() < 0.3) object.limit = pick(['5', '24', '48', '500', '0']);
  const want = plain(object);
  const got = runSearch(catalog, object);
  const { limit } = got;
  const { page } = got;
  const ids = got.items.map((entry) => entry.id);
  const expected = want.slice((page - 1) * limit, page * limit).map((entry) => entry.id);
  assert.deepEqual(ids, expected, `items for ${JSON.stringify(object)}`);
  assert.equal(got.total, want.length, `total for ${JSON.stringify(object)}`);
  compared++;
}
ok(
  `300 different searches give the same products, order and total as the plain way (${compared})`,
  compared === 300,
);
ok(
  'the cards carry the short description',
  runSearch(catalog, {}).items[0].description === 'about this product',
);

// ---- 2. the answers are kept ----
forgetAll();
let loads = 0;
const db = { cache: { version: 1, ttl: 60000 }, loads: () => loads };
// searchCatalog gets its catalog from loadCatalog(db): stand it in with the made-up one by pre-filling the memo
import { remember } from '../../api/shared/lib/memo.js';

await remember('catalog', db.cache, async () => (loads++, catalog));
const currentSearchCatalog = await searchCatalog(db, { q: 'cotton', sort: 'newest' });
const value = await searchCatalog(db, { sort: 'newest', q: 'cotton', unused: 'x' });
ok(
  'the same question in another order is answered from the kept answer',
  currentSearchCatalog === value,
);
const item = await searchCatalog(db, { q: 'silk', sort: 'newest' });
ok(
  'another question gets its own answer',
  item !== currentSearchCatalog && item.total !== currentSearchCatalog.total,
);
ok('the catalog was read once for all of them', loads === 1);
db.cache = { version: 2, ttl: 60000 };
forgetAll();
await remember('catalog', db.cache, async () => (loads++, catalog));
const data = await searchCatalog(db, { q: 'cotton', sort: 'newest' });
ok(
  'a new data version works the answer out again',
  data !== currentSearchCatalog && data.total === currentSearchCatalog.total,
);
ok(
  'a limit or page beyond the allowed range is the same question as the allowed one',
  questionKey({ limit: '500' }, catalog.filters) === questionKey({ limit: '48' }, catalog.filters),
);
ok(
  'a made-up sort is the same question as the default',
  questionKey({ sort: 'x' }, catalog.filters) === questionKey({}, catalog.filters),
);

// ---- 3. the cache keeps a busy entry ----
forgetAll();
let built = 0;
const keep = { version: 1, ttl: 60000 };
await remember('catalog', keep, async () => ++built);
for (let index = 0; index < 1500; index++) {
  await remember(`search:${index}`, keep, async () => index);
  await remember('catalog', keep, async () => ++built); // the catalog is read all the time
}
ok('with many answers kept, the busy catalog is never the one dropped', built === 1);

console.log(`\ncatalog: ${count} checks passed`);
