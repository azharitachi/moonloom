// Large-shop mode: the database index must give the same answers as the in-memory catalog.
// Builds a store (600 products, variants, filters, promotions, upcoming launches) in a database, builds the index,
// then asks 400 random questions both ways and compares products, totals and every facet count.
//   node tests/unit/index.test.mjs        on SQLite (what D1 is)
//   node tests/unit/index.test.mjs --pg   on PostgreSQL (PGlite, the real Postgres engine compiled to WebAssembly, with pg_trgm)
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { forgetAll } from '../../api/shared/lib/memo.js';
import { toPgPlaceholders } from '../../api/shared/db/placeholders.js';
import * as migrations from '../../scripts/lib/migrations.mjs';
import { loadCatalog } from '../../api/storefront/services/catalog/loadCatalog.js';
import {
  runSearch,
  searchCatalog,
  catalogProduct,
  cardsByIds,
  similarCards,
} from '../../api/storefront/services/catalog/search.js';
import {
  refreshAfterChange,
  refreshIndex,
  refreshIfDue,
} from '../../api/storefront/services/catalog/indexBuild.js';

const ok = (match) => console.log(`  ✓ ${match}`);
const PG = process.argv.includes('--pg');
let queries = 0;
let db;
if (PG) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pg_trgm } = await import('@electric-sql/pglite/contrib/pg_trgm');
  const pgl = new PGlite({ extensions: { pg_trgm } });
  await pgl.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm');
  const callback = async (text, item = []) => pgl.query(toPgPlaceholders(text), item);
  db = {
    kind: 'pg',
    driver: 'postgres',
    cache: { version: 1, ttl: 0 },
    catalogMode: 'indexed',
    all: async (text, item) => (queries++, (await callback(text, item)).rows),
    first: async (text, item) => (queries++, (await callback(text, item)).rows[0] || null),
    run: async (text, item) => ({ changes: (await callback(text, item)).affectedRows ?? 0 }),
    batch: async (list) => {
      await pgl.transaction(async (tx) => {
        for (const [text, item = []] of list) await tx.query(toPgPlaceholders(text), item);
      });
    },
    exec: (text) => pgl.exec(text),
    rows: async (text) => (await callback(text)).rows,
  };
} else {
  const raw = new DatabaseSync(':memory:');
  db = {
    kind: 'd1',
    driver: 'd1',
    cache: { version: 1, ttl: 0 },
    catalogMode: 'indexed',
    async all(text, item = []) {
      queries++;
      return raw.prepare(text).all(...item);
    },
    async first(text, item = []) {
      queries++;
      return raw.prepare(text).get(...item) || null;
    },
    async run(text, item = []) {
      return { changes: Number(raw.prepare(text).run(...item).changes) };
    },
    async batch(list) {
      raw.exec('BEGIN');
      try {
        for (const [text, item = []] of list) raw.prepare(text).run(...item);
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
    async exec(text) {
      raw.exec(text);
    },
    async rows(text) {
      return raw.prepare(text).all();
    },
  };
}
await migrations.migrate(db);

// ---- a store ----
let seed = 7;
const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const pick = (value) => value[Math.floor(rnd() * value.length)];
const seedStatements = [];
let run = (text, item = []) => seedStatements.push([text, item]); // the store is made first, then written in one go
const cats = ['shirts', 'shoes', 'bags', 'watches', 'hats', 'belts'];
cats.forEach((cat, index) =>
  run('INSERT INTO categories (id, name, slug, sort_order) VALUES (?,?,?,?)', [
    `c${index}`,
    `Cat ${cat}`,
    cat,
    index,
  ]),
);
run(
  "INSERT INTO filters (id, slug, label, type, display, sort_order) VALUES ('fb','brand','Brand','custom','chips',5)",
);
run(
  "INSERT INTO filters (id, slug, label, type, display, sort_order) VALUES ('fm','material','Material','option','chips',6)",
);
const brands = ['nidra', 'zara', 'khaadi', 'gul', 'ahmed'];
brands.forEach((brand, index) =>
  run('INSERT INTO filter_values (id, filter_id, label, slug, sort_order) VALUES (?,?,?,?,?)', [
    `b${index}`,
    'fb',
    brand.toUpperCase(),
    brand,
    index,
  ]),
);
for (const [key, [slug, type, display]] of [
  ['category', 'category', 'chips'],
  ['price', 'price', 'range'],
  ['size', 'size', 'chips'],
  ['color', 'color', 'swatches'],
].entries())
  run('INSERT INTO filters (id, slug, label, type, display, sort_order) VALUES (?,?,?,?,?,?)', [
    `f-${slug}`,
    slug,
    slug,
    type,
    display,
    key,
  ]);
const colorFilter = 'f-color';
const colors = ['Red', 'Blue', 'Black', 'White', 'Green'];
colors.forEach((color, index) =>
  run(
    'INSERT INTO filter_values (id, filter_id, label, slug, swatch, sort_order) VALUES (?,?,?,?,?,?)',
    [`col${index}`, colorFilter, color, color.toLowerCase(), `#00${index}${index}00`, index],
  ),
);
const sizes = ['S', 'M', 'L', 'XL', 'Standard'];
const mats = ['Cotton', 'Lawn', 'Silk'];
const words = [
  'cotton',
  'summer',
  'classic',
  'leather',
  'قمیض',
  'نیلی',
  'shirt',
  'sport',
  'premium',
  'kids',
];
const day = (number) => new Date(Date.UTC(2026, 0, 1) + number * 60000).toISOString();
const ids = [];
for (let index = 0; index < 600; index++) {
  const id = `p${String(index).padStart(4, '0')}`;
  ids.push(id);
  const name = `${pick(words)} ${pick(words)} ${index}`;
  const price = 200 + Math.floor(rnd() * (index % 7 === 0 ? 30000 : 4000));
  run(
    'INSERT INTO products (id, category_id, name, slug, description, price, compare_at_price, images, is_active, is_featured, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    [
      id,
      `c${index % 6}`,
      name,
      `slug-${index}`,
      `${pick(words)} description ${pick(words)}`,
      price,
      index % 5 === 0 ? price + 300 : null,
      '["/api/media/a.webp","/api/media/b.webp"]',
      index % 37 === 0 ? 0 : 1,
      rnd() < 0.15 ? 1 : 0,
      day(index),
    ],
  );
  const nv = 1 + Math.floor(rnd() * 4);
  for (let counter = 0; counter < nv; counter++)
    run(
      'INSERT INTO product_variants (id, product_id, size, color, sku, stock, price, extra) VALUES (?,?,?,?,?,?,?,?)',
      [
        `v${index}-${counter}`,
        id,
        pick(sizes),
        pick(colors),
        `SKU-${index}-${counter}`,
        rnd() < 0.3 ? 0 : 1 + Math.floor(rnd() * 9),
        rnd() < 0.2 ? price + 100 : null,
        JSON.stringify({ material: pick(mats) }),
      ],
    );
  if (index % 9 === 0)
    run('INSERT INTO variant_barcodes (barcode, variant_id, created_at) VALUES (?,?,?)', [
      `890100${String(index).padStart(6, '0')}`,
      `v${index}-0`,
      '2026-01-01',
    ]);
  if (rnd() < 0.5)
    run('INSERT INTO product_filter_values (product_id, value_id) VALUES (?,?)', [
      id,
      `b${Math.floor(rnd() * 5)}`,
    ]);
  if (index % 53 === 1)
    run('INSERT INTO product_launch (product_id, launch_at, price_tba, teaser) VALUES (?,?,?,?)', [
      id,
      '2099-01-01T00:00:00.000Z',
      index % 2,
      1,
    ]);
}
run(
  "INSERT INTO discounts (id, name, kind, type, value, is_active, created_at) VALUES ('d1','Eid','product','percent',20,1,'2026-01-01')",
);
for (const id of ids.filter((_, index) => index % 11 === 0))
  run('INSERT INTO discount_items (id, discount_id, product_id, qty) VALUES (?,?,?,1)', [
    `di-${id}`,
    'd1',
    id,
  ]);

for (const [sql, params] of seedStatements) await db.run(sql, params);
run = (text, item = []) => db.run(text, item);

// ---- build ----
let currentRefreshIndex = await refreshIndex(db);
assert.equal(currentRefreshIndex.done, true, JSON.stringify(currentRefreshIndex));
const mem = await loadCatalog({ ...db, cache: { version: 1, ttl: 0 } });
const st = await db.first('SELECT * FROM product_index_state');
assert.equal(st.ready, 1);
assert.equal(st.total_all, mem.products.length);
ok(`index built: ${st.total_all} products, full-text search ${st.fts ? 'on' : 'off (LIKE)'}`);

if (PG) {
  // the trigram index is there and Postgres uses it for the shop's search
  await db.run('SET enable_seqscan = off');
  const plan = (
    await db.all(
      "EXPLAIN SELECT i.id FROM product_index i WHERE i.search_text LIKE '%shirt%' ESCAPE '\\'",
    )
  )
    .map((item) => item['QUERY PLAN'])
    .join(' ');
  await db.run('SET enable_seqscan = on');
  assert.match(plan, /pix_trgm/, plan);
  ok('on Postgres the search uses the trigram index (pix_trgm)');
}

// ---- 400 random questions, both ways ----
const strip = (item) => JSON.parse(JSON.stringify(item));
const questions = [];
for (let thirdIndex = 0; thirdIndex < 400; thirdIndex++) {
  const object = {};
  if (rnd() < 0.3)
    object.q = pick([
      'cotton',
      'sho',
      'summer shirt',
      'قمیض',
      'نیل',
      'kids',
      'zz',
      'a',
      ' Classic ',
      '10',
    ]);
  if (rnd() < 0.3)
    object.category = [pick(cats), pick(cats)].slice(0, 1 + Math.floor(rnd() * 2)).join(',');
  if (rnd() < 0.25) object.size = [pick(sizes), pick(sizes)].join(',');
  if (rnd() < 0.25) object.color = pick(colors).toLowerCase();
  if (rnd() < 0.2) object.brand = [pick(brands), pick(brands)].join(',');
  if (rnd() < 0.2) object.material = pick(mats).toLowerCase();
  if (rnd() < 0.2) object.minPrice = String(Math.floor(rnd() * 3000));
  if (rnd() < 0.2) object.maxPrice = String(1000 + Math.floor(rnd() * 20000));
  if (rnd() < 0.1) object.sale = '1';
  if (rnd() < 0.08) object.deal = 'd1';
  if (rnd() < 0.1) object.availability = pick(['upcoming', 'available']);
  object.sort = pick(['recommended', 'newest', 'price_asc', 'price_desc', 'name']);
  object.limit = String(pick([5, 12, 24]));
  object.page = String(1 + Math.floor(rnd() * 3));
  questions.push(object);
}
let compared = 0;
for (const question of questions) {
  forgetAll();
  const want = strip(runSearch(mem, question));
  forgetAll();
  const got = strip(await searchCatalog(db, question));
  const where = JSON.stringify(question);
  assert.equal(got.total, want.total, `total for ${where}`);
  assert.deepEqual(got.facets, want.facets, `facets for ${where}`);
  assert.equal(got.items.length, want.items.length, `page size for ${where}`);
  if (question.sort === 'price_asc' || question.sort === 'price_desc')
    assert.deepEqual(
      got.items.map((item) => item.price),
      want.items.map((item) => item.price),
      `prices for ${where}`,
    );
  else if (question.sort === 'name')
    assert.deepEqual(
      got.items.map((item) => item.name.toLowerCase()),
      want.items.map((item) => item.name.toLowerCase()),
      `names for ${where}`,
    );
  else assert.deepEqual(got.items, want.items, `products for ${where}`);
  compared++;
}
ok(
  `${compared} random searches (text, category, size, colour, brand, material, price, sale, promotion, upcoming, sorts, pages) give the same products, totals and facet counts`,
);

// ---- what can be typed: SKU, barcode, variant colour and extra options, in both modes ----
for (const [word, id] of [
  ['sku-12-0', 'p0012'],
  ['890100000018', 'p0018'],
  ['sku-45', 'p0045'],
]) {
  forgetAll();
  const viaIndex = await searchCatalog(db, { q: word, limit: '48' });
  const viaMemory = runSearch(mem, { q: word, limit: '48' });
  assert.ok(
    viaMemory.items.some((item) => item.id === id),
    `${word} finds ${id} in memory mode`,
  );
  assert.ok(
    viaIndex.items.some((item) => item.id === id),
    `${word} finds ${id} in large-shop mode`,
  );
}
ok('a SKU (whole or the start of it), a barcode and variant words are found, in both modes');

// ---- one product, cards, similar ----
const product = mem.products.find((currentProduct) => !currentProduct.upcoming);
const one = await catalogProduct(db, product.slug);
assert.equal(one.id, product.id);
assert.deepEqual([...(one.values.brand || [])], [...(product.values.brand || [])]);
assert.equal(one.variants.length, product.variants.length);
const cards = await cardsByIds(db, [mem.products[3].id, 'nope', mem.products[1].id]);
assert.deepEqual(
  cards.map((card) => card.id),
  [mem.products[3].id, mem.products[1].id],
);
const sim = await similarCards(db, product.slug, 6);
assert.ok(sim.items.length > 0 && sim.items.every((item) => item.id !== product.id));
ok('product page data, wishlist cards and similar products come from the index');

// ---- refreshing: only what changed is written, removed products leave, new ones appear ----
currentRefreshIndex = await refreshIndex(db);
assert.equal(currentRefreshIndex.written, 0);
ok('a second refresh with nothing changed writes nothing');
await run('UPDATE products SET name = ?, price = ? WHERE id = ?', ['Brand new name', 777, 'p0002']);
await run('UPDATE products SET is_active = 0 WHERE id = ?', ['p0003']);
await run('UPDATE product_variants SET stock = 0 WHERE product_id = ?', ['p0004']);
await run('UPDATE store_version SET n = n + 1 WHERE id = 1');
db.cache = { version: (await db.first('SELECT n FROM store_version')).n, ttl: 0 };
currentRefreshIndex = await refreshIfDue(db);
assert.equal(currentRefreshIndex.written, 3, JSON.stringify(currentRefreshIndex));
forgetAll();
const after = await searchCatalog(db, { q: 'brand new name', limit: '5' });
assert.deepEqual(
  after.items.map((item) => item.name),
  ['Brand new name'],
);
assert.equal((await searchCatalog(db, {})).total, mem.products.length - 1);
assert.equal(await catalogProduct(db, 'slug-3'), null);
assert.equal((await refreshIfDue(db)).skipped, 'fresh');
ok(
  'an edit, a switched-off product and a stock change reach the index, and a refresh with nothing new does nothing',
);

// ---- a refresh cut short carries on ----
await run('UPDATE products SET price = price + 1');
await run('UPDATE store_version SET n = n + 1 WHERE id = 1');
const n3 = (await db.first('SELECT n FROM store_version')).n;
db.cache = { version: n3, ttl: 0 };
currentRefreshIndex = await refreshIndex(db, { budgetMs: -1 });
assert.equal(currentRefreshIndex.done, false);
assert.ok((await db.first('SELECT built_version FROM product_index_state')).built_version < n3);
currentRefreshIndex = await refreshIndex(db);
assert.equal(currentRefreshIndex.done, true);
assert.equal((await db.first('SELECT built_version FROM product_index_state')).built_version, n3);
ok('a refresh that runs out of time stops cleanly and the next one finishes it');

// ---- the shared cache (Workers KV): answers are kept, and a change in the shop makes them new ----
const kv = new Map();
let gets = 0;
let puts = 0;
db.kv = {
  get: async (key) => (gets++, kv.has(key) ? JSON.parse(kv.get(key)) : null),
  put: async (key, value) => (puts++, kv.set(key, value)),
};
const pending = [];
db.defer = (item) => pending.push(item);
db.cache = { version: (await db.first('SELECT n FROM store_version')).n, ttl: 30000 };
const ask = { q: 'shirt', sort: 'newest', limit: '12' };
forgetAll();
const first = strip(await searchCatalog(db, ask));
await Promise.all(pending.splice(0));
assert.ok(puts >= 2, 'the answer and its counts are kept in KV');
forgetAll(); // another instance of the shop: nothing in its own memory
queries = 0;
const again = strip(await searchCatalog(db, ask));
assert.deepEqual(again, first);
assert.ok(gets > 0, 'KV was asked');
assert.equal(queries, 1, `a kept answer needs only the index state (queries: ${queries})`);
ok(
  'a question answered once is answered from KV by every other instance, with one cheap database read',
);

await run('UPDATE products SET name = ? WHERE id = ?', ['Shirt renamed by the admin', 'p0010']);
await run('UPDATE store_version SET n = n + 1 WHERE id = 1');
db.cache = { version: (await db.first('SELECT n FROM store_version')).n, ttl: 30000 };
refreshAfterChange(db); // what happens after an admin saves
await Promise.all(pending.splice(0));
forgetAll();
const fresh = strip(await searchCatalog(db, { q: 'renamed by the admin', limit: '5' }));
assert.deepEqual(
  fresh.items.map((item) => item.name),
  ['Shirt renamed by the admin'],
);
const changed = strip(await searchCatalog(db, ask));
assert.equal(
  changed.total,
  strip(runSearch(await loadCatalog({ ...db, kv: null, cache: { version: 9, ttl: 0 } }), ask))
    .total,
);
ok('after an admin change the index follows at once and the kept answers are not used any more');

db.kv = {
  get: async () => {
    throw new Error('KV down');
  },
  put: async () => {
    throw new Error('KV down');
  },
};
forgetAll();
assert.equal((await searchCatalog(db, ask)).total, changed.total);
ok('if KV is down the shop answers from the database');
console.log('\nindex: all checks passed');
