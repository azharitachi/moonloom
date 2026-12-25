// Large-shop mode: builds and refreshes the database index from the catalog, a few products at a time.
import { forget } from '../../../shared/lib/memo.js';
import { buildCatalog } from './loadCatalog.js';
import { swatchMap, toCard } from './cards.js';
import {
  ensureFts,
  ensureTables,
  fingerprint,
  insertRows,
  readState,
  SCHEMA,
} from './indexStore.js';
import { facetsFor, indexState } from './indexSearch.js';
import { parseSelection } from './params.js';
import { chunk } from '../../lib/chunk.js';

// Builds and refreshes the product_index tables from the same catalog the in-memory mode uses (so prices, promotions and
// launch rules are worked out in one place). Only products whose content changed are written, so a refresh after a small edit
// costs a few writes, and a refresh that is cut short (time budget) carries on where it stopped next time.

export function pack(product, swatches) {
  const data = JSON.stringify(product, (key, value) =>
    value instanceof Set ? [...value] : key === 'searchText' ? undefined : value,
  );
  const card = JSON.stringify(toCard(product, swatches));
  const row = [
    product.id,
    product.slug,
    product.name,
    product.name.toLowerCase(),
    product.category_slug,
    product.price,
    product.compare_at_price != null && product.compare_at_price > product.price ? 1 : 0,
    product.is_featured ? 1 : 0,
    product.created_at,
    product.upcoming ? 1 : 0,
    product.searchText,
    card,
    data,
    fingerprint(data + card + product.searchText),
    product.rating_score ?? 3,
    product.review_count || 0,
  ];
  const seen = new Set();
  const variants = [];
  for (const variant of product.variants) {
    if (variant.stock <= 0) continue;
    const text = `${variant.size.toLowerCase()}|${variant.color.toLowerCase()}`;
    if (seen.has(text)) continue;
    seen.add(text);
    variants.push([
      product.id,
      variant.size,
      variant.color,
      variant.size.toLowerCase(),
      variant.color.toLowerCase(),
    ]);
  }
  const values = [];
  for (const [slug, set] of Object.entries(product.values))
    for (const item of set) values.push([product.id, slug, item]);
  for (const deal_id of product.deal_ids || []) values.push([product.id, '__deal', deal_id]);
  return { row, hash: row[13], variants, values };
}

const COLS = [
  'id',
  'slug',
  'name',
  'name_l',
  'category_slug',
  'price',
  'on_sale',
  'is_featured',
  'created_at',
  'upcoming',
  'search_text',
  'card',
  'data',
  'hash',
  'rating_score',
  'review_count',
];

export async function refreshIndex(db, { budgetMs = 20000 } = {}) {
  const t0 = Date.now();
  await ensureTables(db);
  const fts = await ensureFts(db);
  await db.run(
    `INSERT INTO product_index_state (id, schema, ready, lease_until) SELECT 1, ${SCHEMA}, 0, '' WHERE NOT EXISTS (SELECT 1 FROM product_index_state WHERE id = 1)`,
  );
  const lease = new Date(t0 + Math.max(budgetMs, 30000) + 15000).toISOString();
  const got = await db.run(
    'UPDATE product_index_state SET lease_until = ? WHERE id = 1 AND lease_until < ?',
    [lease, new Date(t0).toISOString()],
  );
  if (!got.changes) return { skipped: 'busy' };
  try {
    const version = Number(
      (await db.first('SELECT n FROM store_version WHERE id = 1').catch(() => null))?.n ?? 0,
    );
    const catalog = await buildCatalog(db);
    const swatches = swatchMap(catalog.filters);
    const mine = new Map(catalog.products.map((product) => [product.id, pack(product, swatches)]));
    const have = new Map(
      (await db.all('SELECT id, hash FROM product_index')).map((item) => [item.id, item.hash]),
    );
    const gone = [...have.keys()].filter((id) => !mine.has(id));
    const changed = [...mine].filter(([id, item]) => have.get(id) !== item.hash).map(([id]) => id);

    let done = true;
    const work = [...gone.map((id) => ({ id, drop: true })), ...changed.map((id) => ({ id }))];
    for (const part of chunk(work, 30)) {
      if (Date.now() - t0 > budgetMs) {
        done = false;
        break;
      }
      const ids = part.map((item) => item.id);
      const match = ids.map(() => '?').join(', ');
      const stmts = [];
      if (fts)
        stmts.push([
          `DELETE FROM product_fts WHERE rowid IN (SELECT n FROM product_index WHERE id IN (${match}))`,
          ids,
        ]);
      stmts.push(
        [`DELETE FROM product_index_variants WHERE product_id IN (${match})`, ids],
        [`DELETE FROM product_index_values WHERE product_id IN (${match})`, ids],
        [`DELETE FROM product_index WHERE id IN (${match})`, ids],
      );
      const add = part.filter((item) => !item.drop).map((item) => mine.get(item.id));
      stmts.push(
        ...insertRows(
          'product_index',
          COLS,
          add.map((item) => item.row),
        ),
      );
      stmts.push(
        ...insertRows(
          'product_index_variants',
          ['product_id', 'size', 'color', 'size_l', 'color_l'],
          add.flatMap((item) => item.variants),
        ),
      );
      stmts.push(
        ...insertRows(
          'product_index_values',
          ['product_id', 'filter_slug', 'value_slug'],
          add.flatMap((item) => item.values),
        ),
      );
      if (fts && add.length)
        stmts.push([
          `INSERT INTO product_fts (rowid, search_text) SELECT n, search_text FROM product_index WHERE id IN (${add.map(() => '?').join(', ')})`,
          add.map((item) => item.row[0]),
        ]);
      await db.batch(stmts);
    }
    if (!done) return { done: false, left: work.length };

    const upcoming = catalog.products.filter((product) => product.upcoming).length;
    const timed = Number(
      (
        await db
          .first(
            `SELECT (SELECT COUNT(*) FROM discounts WHERE is_active = 1 AND (starts_at IS NOT NULL OR ends_at IS NOT NULL))
                  + (SELECT COUNT(*) FROM product_launch WHERE launch_at IS NOT NULL) AS n`,
          )
          .catch(() => ({ n: 1 }))
      )?.n || 0,
    );
    const state = {
      filters: catalog.filters,
      categories: catalog.categories,
      fts,
      total_all: catalog.products.length,
      total_upcoming: upcoming,
    };
    const open = await facetsFor(db, state, parseSelection({}, catalog.filters));
    await db.run(
      `UPDATE product_index_state SET schema = ?, ready = 1, built_version = ?, built_at = ?, timed = ?, fts = ?,
              total_all = ?, total_upcoming = ?, filters = ?, categories = ?, facets_open = ? WHERE id = 1`,
      [
        SCHEMA,
        version,
        new Date().toISOString(),
        timed > 0 ? 1 : 0,
        fts ? 1 : 0,
        state.total_all,
        upcoming,
        JSON.stringify(catalog.filters),
        JSON.stringify(catalog.categories),
        JSON.stringify(open),
      ],
    );
    forget('index:state'); // this instance sees the new index at once; the others within 15 seconds
    await db.run('DELETE FROM product_index_facets WHERE v <> ?', [version]).catch(() => {}); // counts of the older index
    const now = Number(
      (await db.first('SELECT n FROM store_version WHERE id = 1').catch(() => null))?.n ?? version,
    );
    return {
      done: true,
      written: work.length,
      products: catalog.products.length,
      behind: now !== version,
    };
  } finally {
    await db.run("UPDATE product_index_state SET lease_until = '' WHERE id = 1").catch(() => {});
  }
}

const REFRESH_EVERY = 20000;
let lastKick = 0;
// Called by a request that was answered from the index: when the shop has changed since the index was built, refresh it after
// the response is sent (serving the older index meanwhile). At most one try per 20 seconds per instance.
// Refreshes, and again while the shop keeps changing during the refresh (an admin saving several things one after another).
async function refreshUntilCurrent(db, budgetMs = 20000) {
  let object = {};
  for (let index = 0; index < 3; index++) {
    object = await refreshIndex(db, { budgetMs });
    if (!object.behind) break;
  }
  return object;
}

// Called right after an admin changed something that shoppers see: the index is refreshed at once (after the response is sent).
export function refreshAfterChange(db) {
  if (db.catalogMode !== 'indexed' || !db.defer) return;
  lastKick = Date.now();
  db.defer(refreshUntilCurrent(db).catch(() => {}));
}

export function maybeRefresh(db, state) {
  const version = db.cache?.version;
  const old = state?.timed && Date.now() - Date.parse(state.built_at) > 30 * 60000;
  const stale =
    !state?.ready || (version != null && state.built_version !== Number(version)) || old;
  if (!stale || !db.defer || Date.now() - lastKick < REFRESH_EVERY) return;
  lastKick = Date.now();
  db.defer(refreshUntilCurrent(db).catch(() => {}));
}

// The scheduled job: refresh when the shop changed, when orders came in (stock moved), or when a promotion or launch may have started or ended.
export async function refreshIfDue(db, budgetMs = 120000) {
  await ensureTables(db);
  const state = await readState(db);
  let due = !state;
  if (state) {
    const number = Number(
      (await db.first('SELECT n FROM store_version WHERE id = 1').catch(() => null))?.n ?? 0,
    );
    due = state.built_version !== number;
    if (!due && state.timed && Date.now() - Date.parse(state.built_at) > 30 * 60000) due = true;
    if (!due) {
      const object = await db
        .first('SELECT COUNT(*) AS n FROM orders WHERE created_at > ?', [state.built_at])
        .catch(() => ({ n: 1 }));
      due = Number(object?.n) > 0;
    }
  }
  return due ? refreshIndex(db, { budgetMs }) : { skipped: 'fresh' };
}

export { indexState };
