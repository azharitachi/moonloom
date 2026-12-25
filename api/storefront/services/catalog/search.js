// The catalog entry point: listing, search, one product, similar products. Uses the database index in large-shop mode and memory otherwise.
import { remember } from '../../../shared/lib/memo.js';
import { kvRemember } from '../../lib/kvcache.js';
import { fingerprint } from './indexStore.js';
import { buildFacets } from './facets.js';
import { loadCatalog } from './loadCatalog.js';
import { isOpen, matches } from './matcher.js';
import { parseSelection } from './params.js';
import { rankSimilar } from './similar.js';
import { SORTERS, swatchMap, toCard } from './cards.js';
import {
  indexedCards,
  indexedProduct,
  indexedSearch,
  indexedSimilar,
  indexState,
} from './indexSearch.js';
import { maybeRefresh } from './indexBuild.js';

export { SORTERS };

// Large-shop mode (CATALOG_MODE=indexed): answers come from the database index (indexStore.js). While the index is not built
// yet (or cannot be read) the in-memory catalog answers, so a shop never goes without a listing.
const largeShop = async (db) => {
  if (db.catalogMode !== 'indexed') return null;
  const state = await indexState(db);
  maybeRefresh(db, state);
  return state;
};

// The filters (with their values) as the shop shows them.
export async function catalogFilters(db) {
  const state = await largeShop(db);
  return state ? state.filters : (await loadCatalog(db)).filters;
}

// One visible product from the (cached) catalog, by slug; null when it is switched off or hidden until launch.
export async function catalogProduct(db, slug) {
  if (await largeShop(db)) return indexedProduct(db, slug);
  const catalog = await loadCatalog(db);
  return catalog.products.find((product) => product.slug === slug) || null;
}

// The products in one sort order. Sorted once per catalog and kept: a request only filters the sorted list (the order of the
// filtered products is the same as sorting them, because the sort is stable).
const sortedBy = (catalog, key) => {
  let list = catalog.sortedCache.get(key);
  if (!list) {
    list = [...catalog.products].sort(SORTERS[key]);
    catalog.sortedCache.set(key, list);
  }
  return list;
};

// What decides the answer: the same query written in another order (or with other, unused words) is the same question.
export const questionKey = (query, filters) => {
  const sel = parseSelection(query, filters);
  const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 48);
  const page = Math.max(Number(query.page) || 1, 1);
  return JSON.stringify([
    sel,
    query.availability || '',
    SORTERS[query.sort] ? query.sort : 'recommended',
    limit,
    page,
  ]);
};
// Answers are kept for the same time as the catalog (see lib/memo.js): a popular page (the home page, a category) is worked out once,
// not for every shopper. A change made by an admin moves the data version, so nothing stale is shown after it.
export async function searchCatalog(db, query) {
  const state = await largeShop(db);
  if (state) {
    const key = `isearch:${state.built_version}:${questionKey(query, state.filters)}`;
    return remember(key, { version: state.built_version, ttl: db.cache?.ttl || 0 }, () =>
      kvRemember(db, `${key.slice(0, 40)}:${fingerprint(key)}:${key.length}`, 600, () =>
        indexedSearch(db, state, query),
      ),
    );
  }
  const catalog = await loadCatalog(db);
  const key = `search:${questionKey(query, catalog.filters)}`;
  return remember(key, db.cache || {}, async () => runSearch(catalog, query));
}

export function runSearch(catalog, query) {
  const sel = parseSelection(query, catalog.filters);

  // ?availability=upcoming shows only coming-soon products, ?availability=available only what can be bought now
  const avail = query.availability;
  const sortKey = SORTERS[query.sort] ? query.sort : 'recommended';
  const ordered = sortedBy(catalog, sortKey);
  const pool =
    avail === 'upcoming'
      ? ordered.filter((item) => item.upcoming)
      : avail === 'available'
        ? ordered.filter((item) => !item.upcoming)
        : ordered;
  const found = isOpen(sel) ? pool : pool.filter((item) => matches(item, sel));
  const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 48);
  const page = Math.max(Number(query.page) || 1, 1);

  const swatches = swatchMap(catalog.filters);

  return {
    items: found.slice((page - 1) * limit, page * limit).map((item) => toCard(item, swatches)),
    total: found.length,
    page,
    limit,
    facets: buildFacets(catalog, sel),
  };
}

// The products most like `slug` (see similar.js), as cards. Empty when the product is not on sale or is hidden.
export async function similarCards(db, slug, limit) {
  const max = Math.min(Math.max(Number(limit) || 8, 1), 12);
  const state = await largeShop(db);
  if (state) return indexedSimilar(db, state, slug, max);
  const catalog = await loadCatalog(db);
  const base = catalog.products.find((product) => product.slug === slug);
  if (!base) return { items: [] };
  const swatches = swatchMap(catalog.filters);
  return {
    items: rankSimilar(catalog.products, base.id, max).map((item) => toCard(item, swatches)),
  };
}

// Cards for specific products (wishlist), in the order of `ids`.
export async function cardsByIds(db, ids) {
  if (await largeShop(db)) return indexedCards(db, ids);
  const catalog = await loadCatalog(db);
  const swatches = swatchMap(catalog.filters);
  const byId = new Map(catalog.products.map((product) => [product.id, product]));
  return ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((item) => toCard(item, swatches));
}
