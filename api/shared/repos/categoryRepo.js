// Database access for categories.
import { cached } from '../lib/memo.js';
import { newId } from '../lib/ids.js';

const toCategory = (result) => result && { ...result, is_active: !!result.is_active };

export const list = (db, { activeOnly = false } = {}) =>
  cached(db, `categories:${activeOnly}`, async () => {
    const rows = await db.all(
      `SELECT c.*, CAST((SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS INTEGER) AS product_count
       FROM categories c ${activeOnly ? 'WHERE c.is_active = 1' : ''}
       ORDER BY c.sort_order ASC, c.name ASC`,
    );
    return rows.map(toCategory);
  });

// Admin infinite list: one page at a time, optional name search.
export async function listPage(db, { q: query, page = 1, limit = 20 } = {}) {
  const where = query ? 'WHERE c.name LIKE ?' : '';
  const params = query ? [`%${query}%`] : [];
  const rows = await db.all(
    `SELECT c.*, CAST((SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS INTEGER) AS product_count
     FROM categories c ${where} ORDER BY c.sort_order ASC, c.name ASC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  const total = await db.first(
    `SELECT CAST(COUNT(*) AS INTEGER) AS n FROM categories c ${where}`,
    params,
  );
  return { items: rows.map(toCategory), total: total.n, page, limit };
}

export const findById = async (db, id) =>
  toCategory(await db.first('SELECT * FROM categories WHERE id = ?', [id]));

export async function create(db, data) {
  const id = newId();
  await db.run(
    `INSERT INTO categories (id, name, slug, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, data.name, data.slug, data.image_url, data.sort_order, data.is_active],
  );
  return findById(db, id);
}

export async function update(db, id, data) {
  await db.run(
    `UPDATE categories SET name = ?, slug = ?, image_url = ?, sort_order = ?, is_active = ? WHERE id = ?`,
    [data.name, data.slug, data.image_url, data.sort_order, data.is_active, id],
  );
  return findById(db, id);
}

export const countProducts = async (db, id) =>
  (
    await db.first('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM products WHERE category_id = ?', [
      id,
    ])
  ).n;

export const remove = (db, id) => db.run('DELETE FROM categories WHERE id = ?', [id]);
