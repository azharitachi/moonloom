// Large-shop mode: answers listing, search, filters and similar products from the database index.
import { remember } from '../../../shared/lib/memo.js';
import { kvRemember } from '../../lib/kvcache.js';
import { SORTERS, swatchMap, toCard } from './cards.js';
import { priceCuts, shapeVariantFacet } from './facets.js';
import { isOpen } from './matcher.js';
import { parseSelection } from './params.js';
import { rankSimilar } from './similar.js';
import { fingerprint, readState } from './indexStore.js';

// The same answers as search.js, read from the product_index tables (see indexStore.js) instead of from a catalog held in memory.

export const indexState = (db) =>
  remember(
    'index:state',
    { version: 0, ttl: db.cache?.ttl ? Math.min(db.cache.ttl, 15000) : 0 },
    () => readState(db),
  );

const marks = (list) => list.map(() => '?').join(', ');
const phrase = (query) => `"${query.replace(/"/g, '""')}"`;
const like = (query) => `%${query.replace(/[\\%_]/g, '\\$&')}%`;

// The WHERE for a selection. `skip` leaves one filter out, so a facet can count "how many would I get if I picked this option?".
export function where(state, sel, avail, skip = null, alias = 'i') {
  const value = alias;
  const list = [];
  const item = [];
  if (sel.q) {
    if (state.fts && [...sel.q].length >= 3) {
      list.push(`${value}.n IN (SELECT rowid FROM product_fts WHERE product_fts MATCH ?)`);
      item.push(phrase(sel.q));
    } else {
      list.push(`${value}.search_text LIKE ? ESCAPE '\\'`);
      item.push(like(sel.q));
    }
  }
  if (sel.sale) list.push(`${value}.on_sale = 1`);
  if (sel.deal) {
    list.push(
      `EXISTS (SELECT 1 FROM product_index_values v WHERE v.product_id = ${value}.id AND v.filter_slug = '__deal' AND v.value_slug = ?)`,
    );
    item.push(sel.deal);
  }
  if (skip !== 'category' && sel.category.length) {
    list.push(`${value}.category_slug IN (${marks(sel.category)})`);
    item.push(...sel.category);
  }
  if (skip !== 'price' && (sel.minPrice !== null || sel.maxPrice !== null)) {
    list.push(`${value}.price IS NOT NULL`); // a price that is not announced yet never matches a price filter
    if (sel.minPrice !== null) {
      list.push(`${value}.price >= ?`);
      item.push(sel.minPrice);
    }
    if (sel.maxPrice !== null) {
      list.push(`${value}.price <= ?`);
      item.push(sel.maxPrice);
    }
  }
  const sizes = skip === 'size' ? [] : sel.size;
  const colors = skip === 'color' ? [] : sel.color;
  if (sizes.length || colors.length) {
    const parts = [`x.product_id = ${value}.id`];
    if (sizes.length) {
      parts.push(`x.size_l IN (${marks(sizes)})`);
      item.push(...sizes);
    }
    if (colors.length) {
      parts.push(`x.color_l IN (${marks(colors)})`);
      item.push(...colors);
    }
    list.push(`EXISTS (SELECT 1 FROM product_index_variants x WHERE ${parts.join(' AND ')})`);
  }
  for (const [slug, wanted] of Object.entries(sel.custom)) {
    if (skip === slug || !wanted.length) continue;
    list.push(
      `EXISTS (SELECT 1 FROM product_index_values v WHERE v.product_id = ${value}.id AND v.filter_slug = ? AND v.value_slug IN (${marks(wanted)}))`,
    );
    item.push(slug, ...wanted);
  }
  if (avail === 'upcoming') list.push(`${value}.upcoming = 1`);
  else if (avail === 'available') list.push(`${value}.upcoming = 0`);
  return { sql: list.length ? list.join(' AND ') : '1 = 1', params: item };
}

// Products without an announced price go last in both price orders. Names sort by their lower-case form.
const ORDER = {
  recommended: 'i.is_featured DESC, i.created_at DESC, i.id',
  newest: 'i.created_at DESC, i.id',
  price_asc: '(i.price IS NULL), i.price ASC, i.id',
  price_desc: '(i.price IS NULL), i.price DESC, i.id',
  name: 'i.name_l, i.id',
  top_rated:
    'i.rating_score DESC, i.review_count DESC, i.is_featured DESC, i.created_at DESC, i.id',
  most_reviewed:
    'i.review_count DESC, i.rating_score DESC, i.is_featured DESC, i.created_at DESC, i.id',
};

export async function facetsFor(db, state, sel) {
  const facets = [];
  for (const filter of state.filters) {
    let body = null;
    if (filter.type === 'category') {
      const currentWhere = where(state, sel, null, 'category');
      const rows = await db.all(
        `SELECT i.category_slug AS k, COUNT(*) AS c FROM product_index i WHERE ${currentWhere.sql} GROUP BY i.category_slug`,
        currentWhere.params,
      );
      const lookup = new Map(rows.map((row) => [row.k, Number(row.c)]));
      body = {
        options: state.categories
          .map((category) => ({
            value: category.slug,
            label: category.name,
            count: lookup.get(category.slug) || 0,
          }))
          .filter((item) => item.count > 0 || sel.category.includes(item.value)),
      };
    } else if (filter.type === 'price') {
      body = await priceBody(db, state, sel);
    } else if (filter.type === 'size' || filter.type === 'color') {
      const other = filter.type === 'size' ? 'color' : 'size';
      const currentWhere = where(state, sel, null, filter.type);
      const wanted = sel[other];
      const rows = await db.all(
        `SELECT x.${filter.type} AS k, COUNT(DISTINCT x.product_id) AS c FROM product_index_variants x
          WHERE x.product_id IN (SELECT i.id FROM product_index i WHERE ${currentWhere.sql})
          ${wanted.length ? `AND x.${other}_l IN (${marks(wanted)})` : ''} GROUP BY x.${filter.type}`,
        [...currentWhere.params, ...wanted],
      );
      body = shapeVariantFacet(
        filter,
        new Map(rows.map((row) => [row.k, Number(row.c)])),
        filter.type,
      );
    } else if (filter.type === 'custom' || filter.type === 'option') {
      const currentWhere = where(state, sel, null, filter.slug);
      const rows = await db.all(
        `SELECT v.value_slug AS k, COUNT(DISTINCT v.product_id) AS c FROM product_index_values v
          WHERE v.filter_slug = ? AND v.product_id IN (SELECT i.id FROM product_index i WHERE ${currentWhere.sql}) GROUP BY v.value_slug`,
        [filter.slug, ...currentWhere.params],
      );
      const lookup = new Map(rows.map((row) => [row.k, Number(row.c)]));
      body = {
        options: filter.values
          .map((value) => ({
            value: value.slug,
            label: value.label,
            swatch: value.swatch,
            count: lookup.get(value.slug) || 0,
          }))
          .filter((item) => item.count > 0 || sel.custom[filter.slug]?.includes(item.value)),
      };
    }
    const hasContent = body && (body.buckets ? body.buckets.length : body.options.length);
    if (hasContent)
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
  return facets;
}

// Price ranges: the cut points are read from the sorted prices (a few one-row queries), then each range is counted in one query.
async function priceBody(db, state, sel) {
  const currentWhere = where(state, sel, null, 'price');
  const base = `FROM product_index i WHERE ${currentWhere.sql} AND i.price IS NOT NULL`;
  const number = Number(
    (await db.first(`SELECT COUNT(*) AS c ${base}`, currentWhere.params))?.c || 0,
  );
  if (number < 2) return null;
  const at = {};
  for (const item of new Set([
    0,
    Math.floor(number * 0.25),
    Math.floor(number * 0.5),
    Math.floor(number * 0.75),
    number - 1,
  ]))
    at[item] = Number(
      (
        await db.first(
          `SELECT i.price AS v ${base} ORDER BY i.price LIMIT 1 OFFSET ${item}`,
          currentWhere.params,
        )
      )?.v,
    );
  const cut = priceCuts(number, (key) => at[key]);
  if (!cut) return null;
  const { min, max, cuts } = cut;
  const ranges = cuts.slice(0, -1).map((lo, index) => [lo, cuts[index + 1]]);
  const row = await db.first(
    `SELECT ${ranges.map((_, index) => `SUM(CASE WHEN i.price >= ? AND i.price <= ? THEN 1 ELSE 0 END) AS b${index}`).join(', ')} ${base}`,
    [...ranges.flat(), ...currentWhere.params],
  );
  const counts = ranges.map((_, index) => Number(row?.[`b${index}`] || 0));
  const buckets = ranges
    .map(([lo, hi], index) => ({ min: lo, max: hi, count: counts[index] || 0 }))
    .filter((item) => item.count);
  return { min, max, buckets };
}

// Counting the facets of a big result (thousands of products) reads many rows, so the answer is kept in the database too:
// every instance of the shop, and every later visit until the index is rebuilt, reads one row instead of counting again.
async function sharedFacets(db, state, sel) {
  const text = JSON.stringify(sel);
  const content = `${state.built_version}:${fingerprint(text)}:${text.length}`;
  const hit = await db
    .first('SELECT body FROM product_index_facets WHERE k = ?', [content])
    .catch(() => null);
  if (hit) return JSON.parse(hit.body);
  const facets = await facetsFor(db, state, sel);
  await db
    .batch([
      ['DELETE FROM product_index_facets WHERE k = ?', [content]],
      [
        'INSERT INTO product_index_facets (k, v, body) VALUES (?, ?, ?)',
        [content, state.built_version, JSON.stringify(facets)],
      ],
    ])
    .catch(() => {});
  return facets;
}

// The listing for one question. null when the index is not ready (the caller then uses the in-memory catalog).
export async function indexedSearch(db, state, query) {
  const sel = parseSelection(query, state.filters);
  const avail = query.availability;
  const sortKey = SORTERS[query.sort] ? query.sort : 'recommended';
  const limit = Math.min(Math.max(Number(query.limit) || 12, 1), 48);
  const page = Math.max(Number(query.page) || 1, 1);
  const open = isOpen(sel);
  const currentWhere = where(state, sel, avail);
  const ttl = db.cache?.ttl ? Math.max(db.cache.ttl, 120000) : 0;
  const fkey = `ifacets:${state.built_version}:${JSON.stringify(sel)}`;
  const [rows, total, facets] = await Promise.all([
    db.all(
      `SELECT i.card FROM product_index i WHERE ${currentWhere.sql} ORDER BY ${ORDER[sortKey]} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      currentWhere.params,
    ),
    open && (!avail || avail === 'upcoming' || avail === 'available')
      ? Promise.resolve(
          avail === 'upcoming'
            ? state.total_upcoming
            : avail === 'available'
              ? state.total_all - state.total_upcoming
              : state.total_all,
        )
      : db
          .first(
            `SELECT COUNT(*) AS c FROM product_index i WHERE ${currentWhere.sql}`,
            currentWhere.params,
          )
          .then((result) => Number(result?.c || 0)),
    open
      ? Promise.resolve(state.facets_open)
      : remember(fkey, { version: state.built_version, ttl }, () =>
          kvRemember(db, `${fkey}:${fingerprint(fkey)}`, 600, () => sharedFacets(db, state, sel)),
        ),
  ]);
  return { items: rows.map((row) => JSON.parse(row.card)), total, page, limit, facets };
}

const revive = (result) => {
  if (!result) return null;
  const parse = JSON.parse(result.data);
  parse.values = Object.fromEntries(
    Object.entries(parse.values || {}).map(([key, value]) => [key, new Set(value)]),
  );
  parse.searchText = '';
  return parse;
};

export async function indexedProduct(db, slug) {
  return revive(await db.first('SELECT data FROM product_index WHERE slug = ?', [slug]));
}

export async function indexedCards(db, ids) {
  if (!ids.length) return [];
  const rows = await db.all(`SELECT id, card FROM product_index WHERE id IN (${marks(ids)})`, ids);
  const by = new Map(rows.map((row) => [row.id, JSON.parse(row.card)]));
  return ids.map((id) => by.get(id)).filter(Boolean);
}

// Similar products, ranked as in similar.js, from the products of the same category (the newest and featured first).
export async function indexedSimilar(db, state, slug, max) {
  const base = await indexedProduct(db, slug);
  if (!base) return { items: [] };
  const rows = await db.all(
    `SELECT data FROM product_index WHERE category_slug = ? AND id <> ? ORDER BY is_featured DESC, created_at DESC LIMIT 300`,
    [base.category_slug, base.id],
  );
  const swatches = swatchMap(state.filters);
  const pool = [base, ...rows.map(revive)];
  return { items: rankSimilar(pool, base.id, max).map((item) => toCard(item, swatches)) };
}
