// The stock ledger: every change of stock (a sale, a receipt, a transfer, a write-off, a count) is one row in stock_movements,
// written in the SAME database batch as the change itself. Locations are branches and warehouses.
// Expiry products (a row in product_expiry) are also kept in batches (stock_batches): the stock of a location is the sum of its
// active batches, and sales take the batch that expires first.
import { failIf } from '../../db/guard.js';
import { badRequest } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';

export const TYPES = ['branch', 'warehouse'];
const TABLE = {
  branch: ['branch_stock', 'branch_id'],
  warehouse: ['warehouse_stock', 'warehouse_id'],
};
const inList = (length) => Array(length).fill('?').join(',');
export const today = () => nowIso().slice(0, 10);

// ---- is the add-on on? ----------------------------------------------------------------------------------------------------------
export async function warehouseMode(db) {
  let row = null;
  let br = null;
  try {
    row = await db.first('SELECT enabled, max_warehouses FROM store_warehouse WHERE id = 1');
  } catch {
    /* table not created yet */
  }
  try {
    br = await db.first('SELECT branches_enabled FROM store_fulfilment WHERE id = 1');
  } catch {
    /* none */
  }
  return {
    enabled: !!Number(row?.enabled) && !!Number(br?.branches_enabled),
    max: Number(row?.max_warehouses) || 0,
  };
}
// Stock tracking: stock changes only through receipts, transfers, counts and write-offs, with expiry batches. It is on for every store
// with warehouses, and a store with only branches can switch it on itself (it cannot be switched off again: batches and the history
// would no longer match the numbers).
export async function trackingOn(db) {
  if ((await warehouseMode(db)).enabled) return true;
  try {
    const row = await db.first(
      "SELECT (SELECT value FROM settings WHERE key = 'stock_tracking') AS tracking, (SELECT branches_enabled FROM store_fulfilment WHERE id = 1) AS branches",
    );
    return row?.tracking === '1' && !!Number(row?.branches);
  } catch {
    return false;
  }
}
export const active = trackingOn;

// ---- locations -------------------------------------------------------------------------------------------------------------------
async function findLocation(db, type, id) {
  if (!TYPES.includes(type) || typeof id !== 'string' || !id) return null;
  const row = await db.first(
    `SELECT id, name, is_active FROM ${type === 'branch' ? 'branches' : 'warehouses'} WHERE id = ?`,
    [id],
  );
  return row ? { type, id: row.id, name: row.name, active: !!Number(row.is_active) } : null;
}
export async function requireLocation(db, type, id) {
  const location = await findLocation(db, type, id);
  if (!location) throw badRequest(`Choose a ${type === 'branch' ? 'branch' : 'warehouse'}.`);
  return location;
}
export async function allLocations(db) {
  const where = await db.all(
    'SELECT id, name, city, is_central, is_active FROM warehouses ORDER BY is_central DESC, name',
  );
  const rows = await db.all(
    'SELECT id, name, city, is_active FROM branches ORDER BY sort_order, name',
  );
  return [
    ...where.map((item) => ({
      type: 'warehouse',
      id: item.id,
      name: item.name,
      city: item.city,
      central: !!Number(item.is_central),
      active: !!Number(item.is_active),
    })),
    ...rows.map((item) => ({
      type: 'branch',
      id: item.id,
      name: item.name,
      city: item.city,
      active: !!Number(item.is_active),
    })),
  ];
}

// ---- small helpers ---------------------------------------------------------------------------------------------------------------
export { failIf };
// the shop-wide total of a variant = what the active branches hold
const recomputeVariant = (variantId) => [
  `UPDATE product_variants SET stock = (SELECT COALESCE(SUM(s.stock), 0) FROM branch_stock s JOIN branches b ON b.id = s.branch_id WHERE s.variant_id = product_variants.id AND b.is_active = 1) WHERE id = ?`,
  [variantId],
];
export async function docNumber(db, prefix, table) {
  const date = new Date();
  const stamp = `${String(date.getFullYear()).slice(2)}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  for (let index = 0; index < 8; index += 1) {
    const text = `${prefix}-${stamp}-${String(Math.floor(Math.random() * (index < 5 ? 10000 : 1000000))).padStart(index < 5 ? 4 : 6, '0')}`;
    if (!(await db.first(`SELECT 1 AS x FROM ${table} WHERE number = ?`, [text]))) return text;
  }
  return `${prefix}-${stamp}-${Date.now()}`;
}
export const byOf = (user) => ({
  id: user?.id || null,
  name: user?.name || user?.email || 'System',
});

export async function stockOf(db, loc, variantId) {
  const [text, col] = TABLE[loc.type];
  return Number(
    (
      await db.first(`SELECT stock FROM ${text} WHERE ${col} = ? AND variant_id = ?`, [
        loc.id,
        variantId,
      ])
    )?.stock || 0,
  );
}
export async function trackedSet(db, variantIds) {
  const ids = [...new Set(variantIds)];
  if (!ids.length) return new Set();
  try {
    return new Set(
      (
        await db.all(
          `SELECT v.id FROM product_variants v JOIN product_expiry e ON e.product_id = v.product_id WHERE v.id IN (${inList(ids.length)})`,
          ids,
        )
      ).map((item) => item.id),
    );
  } catch {
    return new Set();
  }
}

// ---- the movement row -------------------------------------------------------------------------------------------------------------
export function movementStmt({ loc, variantId, delta, kind, ref, batchId, unitCost, note, by }) {
  return [
    `INSERT INTO stock_movements (id, at, loc_type, loc_id, variant_id, delta, kind, ref_type, ref_id, batch_id, unit_cost, note, by_user, by_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      nowIso(),
      loc.type,
      loc.id,
      variantId,
      delta,
      kind,
      ref?.type || null,
      ref?.id || null,
      batchId || null,
      unitCost ?? null,
      note || null,
      by?.id || null,
      by?.name || null,
    ],
  ];
}

// Change the stock of one variant at one location, with its ledger row. delta < 0 fails (the whole batch) if there is not enough.
export function applyStock({ loc, variantId, delta, kind, ref, batchId, unitCost, note, by }) {
  const [text, col] = TABLE[loc.type];
  const list = [];
  if (delta < 0)
    list.push(
      ...failIf(
        `COALESCE((SELECT stock FROM ${text} WHERE ${col} = ? AND variant_id = ?), 0) < ?`,
        [loc.id, variantId, -delta],
      ),
    );
  list.push([
    `INSERT INTO ${text} (${col}, variant_id, stock) VALUES (?, ?, ?) ON CONFLICT (${col}, variant_id) DO UPDATE SET stock = ${text}.stock + excluded.stock`,
    [loc.id, variantId, delta],
  ]);
  list.push(movementStmt({ loc, variantId, delta, kind, ref, batchId, unitCost, note, by }));
  if (loc.type === 'branch') list.push(recomputeVariant(variantId));
  return list;
}

// ---- batches ----------------------------------------------------------------------------------------------------------------------
export function newBatch({ loc, variantId, qty, batchNo, expiry, unitCost, supplier }) {
  const id = newId();
  return {
    id,
    stmt: [
      `INSERT INTO stock_batches (id, variant_id, loc_type, loc_id, batch_no, expiry_date, qty, unit_cost, supplier, status, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        id,
        variantId,
        loc.type,
        loc.id,
        batchNo || null,
        expiry || null,
        qty,
        unitCost ?? null,
        supplier || null,
        nowIso(),
      ],
    ],
  };
}
// Batches of a variant at a location that can be sold today, the one that expires first at the front (no date = last).
const sellableBatches = (db, loc, variantId) =>
  db.all(
    `SELECT * FROM stock_batches WHERE loc_type = ? AND loc_id = ? AND variant_id = ? AND status = 'active' AND qty > 0 AND (expiry_date IS NULL OR expiry_date >= ?)
   ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date, received_at, id`,
    [loc.type, loc.id, variantId, today()],
  );

// Which batches to take `qty` from (first expiry first). Throws a clear message when the unexpired batches do not cover it.
export async function fefoPlan(db, loc, variantId, qty, name = 'this item') {
  let need = qty;
  const plan = [];
  for (const item of await sellableBatches(db, loc, variantId)) {
    if (need <= 0) break;
    const take = Math.min(Number(item.qty), need);
    plan.push({
      id: item.id,
      batch_no: item.batch_no,
      expiry_date: item.expiry_date,
      unit_cost: item.unit_cost,
      take,
    });
    need -= take;
  }
  if (need > 0)
    throw badRequest(
      `Not enough stock of ${name} that is still in date. Only ${qty - need} can be used.`,
    );
  return plan;
}
export const takeBatchStatements = (plan) =>
  plan.flatMap((item) => [
    ...failIf('COALESCE((SELECT qty FROM stock_batches WHERE id = ?), 0) < ?', [
      item.id,
      item.take,
    ]),
    ['UPDATE stock_batches SET qty = qty - ? WHERE id = ?', [item.take, item.id]],
  ]);

// Expired batches leave the sellable stock: the batch is quarantined and the location's stock goes down. Safe to run twice.
export async function sweepExpired(db) {
  let rows = [];
  try {
    rows = await db.all(
      `SELECT id, variant_id, loc_type, loc_id, qty FROM stock_batches WHERE status = 'active' AND expiry_date IS NOT NULL AND expiry_date < ? LIMIT 200`,
      [today()],
    );
  } catch {
    return 0;
  }
  if (!rows.length) return 0;
  const list = [];
  const now = nowIso();
  for (const row of rows) {
    const [text, col] = TABLE[row.loc_type] || [];
    if (!text) continue;
    const number = Number(row.qty);
    if (number > 0) {
      const live = `EXISTS (SELECT 1 FROM stock_batches WHERE id = ? AND status = 'active')`;
      list.push([
        `UPDATE ${text} SET stock = stock - ? WHERE ${col} = ? AND variant_id = ? AND ${live}`,
        [number, row.loc_id, row.variant_id, row.id],
      ]);
      list.push([
        `INSERT INTO stock_movements (id, at, loc_type, loc_id, variant_id, delta, kind, ref_type, ref_id, batch_id, note, by_name) SELECT ?, ?, ?, ?, ?, ?, 'expired', 'batch', ?, ?, 'Expired: moved to quarantine', 'System' WHERE ${live}`,
        [newId(), now, row.loc_type, row.loc_id, row.variant_id, -number, row.id, row.id, row.id],
      ]);
      if (row.loc_type === 'branch') list.push(recomputeVariant(row.variant_id));
    }
    list.push([
      'UPDATE stock_batches SET status = ? WHERE id = ? AND status = ?',
      [number > 0 ? 'quarantine' : 'closed', row.id, 'active'],
    ]);
  }
  await db.batch(list);
  return rows.length;
}
// cheap to call before every sale: one indexed query, and only when the add-on is on
export async function sweepIfActive(db) {
  if (await active(db)) await sweepExpired(db);
}

// ---- orders and the till: batches for expiry products ------------------------------------------------------------------------------
// lines: [{ variant_id, qty, name? }]. Takes the batch that expires first, remembers it for the order. [] for products without an expiry date.
export async function allocateForOrder(db, branchId, orderId, lines) {
  if (!(await active(db))) return [];
  const tracked = await trackedSet(
    db,
    lines.map((line) => line.variant_id),
  );
  if (!tracked.size) return [];
  const loc = { type: 'branch', id: branchId };
  const list = [];
  const want = new Map();
  for (const line of lines)
    if (tracked.has(line.variant_id))
      want.set(line.variant_id, {
        qty: (want.get(line.variant_id)?.qty || 0) + line.qty,
        name: line.name,
      });
  for (const [variantId, where] of want) {
    const plan = await fefoPlan(
      db,
      loc,
      variantId,
      where.qty,
      where.name ? `“${where.name}”` : undefined,
    );
    list.push(...takeBatchStatements(plan));
    for (const item of plan)
      list.push([
        'INSERT INTO order_batches (order_id, variant_id, batch_id, qty) VALUES (?, ?, ?, ?)',
        [orderId, variantId, item.id, item.take],
      ]);
  }
  return list;
}
// Items come back (cancel, return, refund): into the batch they left, or into quarantine if that batch has expired meanwhile.
// Call it AFTER the statements that add the units back to the branch stock.
export async function restoreForOrder(db, branchId, orderId, items, by) {
  if (!(await active(db))) return [];
  const tracked = await trackedSet(
    db,
    items.map((item) => item.variant_id),
  );
  if (!tracked.size) return [];
  const loc = { type: 'branch', id: branchId };
  const list = [];
  const back = new Map();
  for (const item of items)
    if (tracked.has(item.variant_id))
      back.set(item.variant_id, (back.get(item.variant_id) || 0) + item.qty);
  for (const [variantId, qty] of back) {
    let need = qty;
    const rows = await db.all(
      `SELECT ob.batch_id, ob.qty, b.status, b.expiry_date FROM order_batches ob JOIN stock_batches b ON b.id = ob.batch_id WHERE ob.order_id = ? AND ob.variant_id = ? ORDER BY ob.qty DESC`,
      [orderId, variantId],
    );
    for (const row of rows) {
      if (need <= 0) break;
      const min = Math.min(Number(row.qty), need);
      need -= min;
      const expired = row.status !== 'active' || (row.expiry_date && row.expiry_date < today());
      if (expired) {
        list.push([
          'UPDATE stock_batches SET qty = qty + ?, status = ? WHERE id = ?',
          [min, 'quarantine', row.batch_id],
        ]);
        list.push(
          ...applyStock({
            loc,
            variantId,
            delta: -min,
            kind: 'expired',
            ref: { type: 'order', id: orderId },
            batchId: row.batch_id,
            note: 'Returned after it expired: moved to quarantine',
            by,
          }),
        );
      } else
        list.push(['UPDATE stock_batches SET qty = qty + ? WHERE id = ?', [min, row.batch_id]]);
      list.push([
        'UPDATE order_batches SET qty = qty - ? WHERE order_id = ? AND variant_id = ? AND batch_id = ?',
        [min, orderId, variantId, row.batch_id],
      ]);
    }
  }
  list.push(['DELETE FROM order_batches WHERE order_id = ? AND qty <= 0', [orderId]]);
  return list;
}

// After a file import has set stock directly: for expiry products make the batches add up to the stock again.
// Missing units become a batch without a date; surplus units come off the batches that expire last.
export async function reconcileBatches(db, variantIds) {
  const tracked = [...(await trackedSet(db, variantIds))];
  if (!tracked.length) return 0;
  const list = [];
  for (const [type, text, col] of [
    ['branch', 'branch_stock', 'branch_id'],
    ['warehouse', 'warehouse_stock', 'warehouse_id'],
  ]) {
    for (let index = 0; index < tracked.length; index += 50) {
      const ids = tracked.slice(index, index + 50);
      const rows = await db.all(
        `SELECT ${col} AS loc_id, variant_id, stock FROM ${text} WHERE variant_id IN (${inList(ids.length)})`,
        ids,
      );
      for (const row of rows) {
        const batches = await db.all(
          `SELECT id, qty FROM stock_batches WHERE loc_type = ? AND loc_id = ? AND variant_id = ? AND status = 'active' AND qty > 0 ORDER BY CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END DESC, expiry_date DESC`,
          [type, row.loc_id, row.variant_id],
        );
        const sum = batches.reduce((total, batch) => total + Number(batch.qty), 0);
        const diff = Number(row.stock) - sum;
        if (diff > 0)
          list.push(
            newBatch({
              loc: { type, id: row.loc_id },
              variantId: row.variant_id,
              qty: diff,
              batchNo: 'Opening stock',
            }).stmt,
          );
        else if (diff < 0) {
          let cut = -diff;
          for (const batch of batches) {
            if (cut <= 0) break;
            const take = Math.min(cut, Number(batch.qty));
            cut -= take;
            list.push([
              "UPDATE stock_batches SET qty = qty - ?, status = CASE WHEN qty - ? <= 0 THEN 'closed' ELSE status END WHERE id = ?",
              [take, take, batch.id],
            ]);
          }
        }
      }
    }
  }
  for (let index = 0; index < list.length; index += 50)
    await db.batch(list.slice(index, index + 50));
  return list.length;
}
