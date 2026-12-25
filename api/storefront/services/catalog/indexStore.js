// Large-shop mode keeps a ready-made copy of the visible catalog in the database (product_index and its helper tables),
// so a request reads only the rows it shows instead of every product. Built and refreshed by indexBuild.js, searched by indexSearch.js.
// The tables are made here, the first time the mode is used: small shops never get them.
export const SCHEMA = 3; // 2: the searched text also holds SKUs, barcodes and variant words. 3: the review score and count, for the rating sorts. An older index is rebuilt

// A short fingerprint of a product's index content.
export const fingerprint = (text) => {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const ch = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

export async function ensureTables(db) {
  const pg = db.driver === 'postgres';
  const stmts = [
    `CREATE TABLE IF NOT EXISTS product_index (
       ${pg ? 'id TEXT PRIMARY KEY' : 'n INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE'},
       slug TEXT NOT NULL, name TEXT NOT NULL, name_l TEXT NOT NULL, category_slug TEXT NOT NULL,
       price DOUBLE PRECISION, on_sale INTEGER NOT NULL DEFAULT 0, is_featured INTEGER NOT NULL DEFAULT 0,
       created_at TEXT NOT NULL, upcoming INTEGER NOT NULL DEFAULT 0, search_text TEXT NOT NULL,
       card TEXT NOT NULL, data TEXT NOT NULL, hash TEXT NOT NULL,
       rating_score DOUBLE PRECISION NOT NULL DEFAULT 3, review_count INTEGER NOT NULL DEFAULT 0)`,
    'CREATE UNIQUE INDEX IF NOT EXISTS pix_slug ON product_index (slug)',
    'CREATE INDEX IF NOT EXISTS pix_cat ON product_index (category_slug, is_featured, created_at)',
    'CREATE INDEX IF NOT EXISTS pix_price ON product_index (price)',
    'CREATE INDEX IF NOT EXISTS pix_new ON product_index (created_at)',
    'CREATE INDEX IF NOT EXISTS pix_feat ON product_index (is_featured, created_at)',
    `CREATE TABLE IF NOT EXISTS product_index_variants (
       product_id TEXT NOT NULL, size TEXT NOT NULL, color TEXT NOT NULL, size_l TEXT NOT NULL, color_l TEXT NOT NULL)`,
    'CREATE INDEX IF NOT EXISTS pixv_product ON product_index_variants (product_id)',
    'CREATE INDEX IF NOT EXISTS pixv_size ON product_index_variants (size_l, product_id)',
    'CREATE INDEX IF NOT EXISTS pixv_color ON product_index_variants (color_l, product_id)',
    `CREATE TABLE IF NOT EXISTS product_index_values (
       product_id TEXT NOT NULL, filter_slug TEXT NOT NULL, value_slug TEXT NOT NULL,
       PRIMARY KEY (product_id, filter_slug, value_slug))`,
    'CREATE INDEX IF NOT EXISTS pixval_value ON product_index_values (filter_slug, value_slug, product_id)',
    'CREATE TABLE IF NOT EXISTS product_index_facets (k TEXT PRIMARY KEY, v INTEGER NOT NULL, body TEXT NOT NULL)',
    `CREATE TABLE IF NOT EXISTS product_index_state (
       id INTEGER PRIMARY KEY, schema INTEGER NOT NULL DEFAULT 1, ready INTEGER NOT NULL DEFAULT 0,
       built_version INTEGER, built_at TEXT, lease_until TEXT NOT NULL DEFAULT '', timed INTEGER NOT NULL DEFAULT 0,
       fts INTEGER NOT NULL DEFAULT 0, total_all INTEGER NOT NULL DEFAULT 0, total_upcoming INTEGER NOT NULL DEFAULT 0,
       filters TEXT, categories TEXT, facets_open TEXT)`,
  ];
  // an index made before the rating sorts has no score columns: add them (it throws when they are already there)
  await db
    .run('ALTER TABLE product_index ADD COLUMN rating_score DOUBLE PRECISION NOT NULL DEFAULT 3')
    .catch(() => {});
  await db
    .run('ALTER TABLE product_index ADD COLUMN review_count INTEGER NOT NULL DEFAULT 0')
    .catch(() => {});
  for (const stmt of stmts) await db.run(stmt);
  // Postgres: a trigram index makes LIKE '%word%' (the shop's search) use an index instead of reading every product, and it
  // works in any script. Best effort: where the extension cannot be made (no permission), searching still works, without it.
  if (pg) {
    try {
      await db.run('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      await db.run(
        'CREATE INDEX IF NOT EXISTS pix_trgm ON product_index USING gin (search_text gin_trgm_ops)',
      );
    } catch {
      /* searching works without it */
    }
  }
}

// Substring search over the names and words of every product. SQLite's trigram full-text index does that, and finds
// words in any script (Urdu too). It is optional: where it cannot be made, searching falls back to LIKE.
export async function ensureFts(db) {
  if (db.driver === 'postgres') return false;
  try {
    await db.run(
      "CREATE VIRTUAL TABLE IF NOT EXISTS product_fts USING fts5(search_text, tokenize='trigram')",
    );
    return true;
  } catch {
    return false;
  }
}

export async function readState(db) {
  try {
    const row = await db.first('SELECT * FROM product_index_state WHERE id = 1');
    if (!row || !Number(row.ready) || Number(row.schema) !== SCHEMA) return null;
    return {
      ...row,
      ready: true,
      fts: !!Number(row.fts),
      total_all: Number(row.total_all),
      total_upcoming: Number(row.total_upcoming),
      built_version: row.built_version == null ? null : Number(row.built_version),
      filters: JSON.parse(row.filters || '[]'),
      categories: JSON.parse(row.categories || '[]'),
      facets_open: JSON.parse(row.facets_open || '[]'),
    };
  } catch {
    return null; // the tables do not exist yet
  }
}

// INSERT statements for many rows, split so no statement has more than ~90 values (D1 allows 100 per statement).
export function insertRows(table, cols, rows) {
  const per = Math.max(1, Math.floor(90 / cols.length));
  const out = [];
  for (let index = 0; index < rows.length; index += per) {
    const part = rows.slice(index, index + per);
    out.push([
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${part.map(() => `(${cols.map(() => '?').join(', ')})`).join(', ')}`,
      part.flat(),
    ]);
  }
  return out;
}
