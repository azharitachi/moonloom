// Database access for promotions and codes.
import { newId, nowIso } from '../lib/ids.js';
import { cached } from '../lib/memo.js';

const toDiscount = (result, items) =>
  result && {
    ...result,
    is_active: !!result.is_active,
    items: items.filter((item) => item.discount_id === result.id),
  };

const itemRows = (db, ids) =>
  ids.length
    ? db.all(
        `SELECT id, discount_id, product_id, variant_id, qty FROM discount_items WHERE discount_id IN (${ids.map(() => '?').join(',')})`,
        ids,
      )
    : Promise.resolve([]);

// Every promotion with its items (the shop and the admin both need them all).
export const listAll = (db) =>
  cached(db, 'discounts', async () => {
    const [rows, items] = await Promise.all([
      db.all('SELECT * FROM discounts ORDER BY created_at DESC'),
      db.all('SELECT id, discount_id, product_id, variant_id, qty FROM discount_items'),
    ]);
    return rows.map((row) => toDiscount(row, items));
  });

export async function findById(db, id) {
  const row = await db.first('SELECT * FROM discounts WHERE id = ?', [id]);
  return row ? toDiscount(row, await itemRows(db, [id])) : null;
}

const itemStatements = (id, items) =>
  items.map((item) => [
    'INSERT INTO discount_items (id, discount_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?, ?)',
    [newId(), id, item.product_id, item.variant_id || null, item.qty || 1],
  ]);

export async function create(db, data) {
  const id = newId();
  await db.batch([
    [
      `INSERT INTO discounts (id, name, description, kind, type, value, starts_at, ends_at, is_active, code, min_order, usage_limit, badge, video_url, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        data.name,
        data.description,
        data.kind,
        data.type,
        data.value,
        data.starts_at,
        data.ends_at,
        data.is_active,
        data.code,
        data.min_order,
        data.usage_limit,
        data.badge,
        data.video_url || null,
        nowIso(),
      ],
    ],
    ...itemStatements(id, data.items),
  ]);
  return findById(db, id);
}

export async function update(db, id, data) {
  await db.batch([
    [
      `UPDATE discounts SET name = ?, description = ?, kind = ?, type = ?, value = ?, starts_at = ?, ends_at = ?, is_active = ?,
        code = ?, min_order = ?, usage_limit = ?, badge = ?, video_url = ? WHERE id = ?`,
      [
        data.name,
        data.description,
        data.kind,
        data.type,
        data.value,
        data.starts_at,
        data.ends_at,
        data.is_active,
        data.code,
        data.min_order,
        data.usage_limit,
        data.badge,
        data.video_url || null,
        id,
      ],
    ],
    ['DELETE FROM discount_items WHERE discount_id = ?', [id]],
    ...itemStatements(id, data.items),
  ]);
  return findById(db, id);
}

export const remove = (db, id) => db.run('DELETE FROM discounts WHERE id = ?', [id]);

export const codeTaken = async (db, code, exceptId) =>
  !!(await db.first('SELECT id FROM discounts WHERE UPPER(code) = ? AND id <> ?', [
    code,
    exceptId || '',
  ]));

export const usedStatements = (ids) =>
  ids.map((id) => ['UPDATE discounts SET used_count = used_count + 1 WHERE id = ?', [id]]);
