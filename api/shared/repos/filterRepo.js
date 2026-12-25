// Database access for filters and their values.
import { newId } from '../lib/ids.js';
import { slugify } from '../lib/slug.js';

export const MAX_FILTERS = 10;

export const RESERVED_SLUGS = [
  'q',
  'sort',
  'page',
  'limit',
  'minPrice',
  'maxPrice',
  'sale',
  'category',
  'price',
  'size',
  'color',
];

const toFilter = (result) => ({
  ...result,
  is_active: !!result.is_active,
  collapsed: !!result.collapsed,
});

export async function listAll(db, { activeOnly = false } = {}) {
  const filters = await db.all(
    `SELECT * FROM filters ${activeOnly ? 'WHERE is_active = 1' : ''} ORDER BY sort_order, label`,
  );
  const values = await db.all('SELECT * FROM filter_values ORDER BY sort_order, label');
  return filters.map((filter) => ({
    ...toFilter(filter),
    values: values.filter((value) => value.filter_id === filter.id),
  }));
}

export async function findById(db, id) {
  return (await listAll(db)).find((item) => item.id === id) || null;
}

// Unique slug among filters, never one of the reserved query-string names.
async function uniqueFilterSlug(db, label) {
  const taken = new Set([
    ...RESERVED_SLUGS,
    ...(await db.all('SELECT slug FROM filters')).map((item) => item.slug),
  ]);
  const root = slugify(label);
  let slug = root;
  for (let counter = 2; taken.has(slug); counter++) slug = `${root}-${counter}`;
  return slug;
}

// Statements that make the filter's values equal to `values` (in the given order).
function valueStatements(filterId, values) {
  const used = new Set();
  const rows = values.map((value, index) => {
    let slug = slugify(value.label);
    for (let counter = 2; used.has(slug); counter++) slug = `${slugify(value.label)}-${counter}`;
    used.add(slug);
    return {
      id: value.id || newId(),
      label: value.label,
      slug,
      swatch: value.swatch || null,
      sort_order: index,
    };
  });
  const keep = rows.map((row) => row.id);
  const del = keep.length
    ? [
        `DELETE FROM filter_values WHERE filter_id = ? AND id NOT IN (${keep.map(() => '?').join(',')})`,
        [filterId, ...keep],
      ]
    : ['DELETE FROM filter_values WHERE filter_id = ?', [filterId]];
  const upserts = rows.map((row) => [
    `INSERT INTO filter_values (id, filter_id, label, slug, swatch, sort_order) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET label = excluded.label, slug = excluded.slug,
       swatch = excluded.swatch, sort_order = excluded.sort_order
     WHERE filter_values.filter_id = excluded.filter_id`,
    [row.id, filterId, row.label, row.slug, row.swatch, row.sort_order],
  ]);
  return [del, ...upserts];
}

export async function create(db, data) {
  const id = newId();
  const slug = await uniqueFilterSlug(db, data.label);
  const max = await db.first(
    'SELECT CAST(COALESCE(MAX(sort_order), 0) AS INTEGER) AS n FROM filters',
  );
  await db.batch([
    [
      `INSERT INTO filters (id, slug, label, type, display, sort_order, is_active, collapsed)
       VALUES (?, ?, ?, 'custom', ?, ?, ?, ?)`,
      [id, slug, data.label, data.display, max.n + 1, data.is_active, data.collapsed],
    ],
    ...valueStatements(id, data.values || []),
  ]);
  return findById(db, id);
}

export async function update(db, existing, data) {
  const statements = [
    [
      'UPDATE filters SET label = ?, display = ?, is_active = ?, collapsed = ? WHERE id = ?',
      [data.label, data.display, data.is_active, data.collapsed, existing.id],
    ],
  ];
  // category and price have no stored values
  if (data.values && ['custom', 'size', 'color', 'option'].includes(existing.type)) {
    statements.push(...valueStatements(existing.id, data.values));
  }
  await db.batch(statements);
  return findById(db, existing.id);
}

export const reorder = (db, ids) =>
  db.batch(
    ids.map((id, index) => ['UPDATE filters SET sort_order = ? WHERE id = ?', [index + 1, id]]),
  );

export const remove = (db, id) => db.run('DELETE FROM filters WHERE id = ?', [id]);

export async function existingValueIds(db, ids) {
  if (!ids.length) return [];
  const rows = await db.all(
    `SELECT v.id FROM filter_values v JOIN filters f ON f.id = v.filter_id
     WHERE f.type = 'custom' AND v.id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return rows.map((row) => row.id);
}

export async function count(db) {
  const row = await db.first('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM filters');
  return row.n;
}
