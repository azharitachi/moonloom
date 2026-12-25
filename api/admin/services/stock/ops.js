// What people do with stock: receive it, set min levels, write it off, count it, look at expiry. Every change goes through the ledger.
import { badRequest, conflict, forbidden, notFound } from '../../../shared/lib/http.js';
import { newId, nowIso } from '../../../shared/lib/ids.js';
import { parseExtra } from '../../../shared/lib/options.js';
import * as ledger from '../../../shared/services/stock/ledger.js';
import { getSettings } from './warehouses.js';

const TABLE = {
  branch: ['branch_stock', 'branch_id'],
  warehouse: ['warehouse_stock', 'warehouse_id'],
};
const inList = (length) => Array(length).fill('?').join(',');
export const REASONS = ['expired', 'damaged', 'lost', 'theft', 'returned_to_supplier', 'other'];
export const BEARERS = ['store', 'supplier'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (content) =>
  DATE.test(content) &&
  !Number.isNaN(Date.parse(`${content}T00:00:00Z`)) &&
  new Date(`${content}T00:00:00Z`).toISOString().slice(0, 10) === content;
const text = (content, name, max, required = false) => {
  const label = typeof content === 'string' ? content.trim() : '';
  if (!label && required) throw badRequest(`${name} is required`);
  if (label.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return label || null;
};
const whole = (value, name, { min = 0, max = 1_000_000 } = {}) => {
  const number = Number(value);
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    !Number.isInteger(number) ||
    number < min ||
    number > max
  )
    throw badRequest(`${name} must be a whole number between ${min} and ${max}`);
  return number;
};

// ---- who may touch which location ------------------------------------------------------------------------------------------------------
// actor: { role: 'admin' | 'branch' | 'warehouse', user, loc: { type, id } | null }
export const isAdmin = (actor) => actor.role === 'admin';
export function mayUse(actor, loc) {
  if (isAdmin(actor)) return true;
  return !!actor.loc && actor.loc.type === loc.type && actor.loc.id === loc.id;
}
export async function useLocation(db, actor, type, id) {
  const loc = await ledger.requireLocation(db, type, id);
  if (!mayUse(actor, loc)) throw forbidden('That location is not yours.');
  return loc;
}
const by = (actor) => ledger.byOf(actor.user);

// ---- stock of one location (with batches) ---------------------------------------------------------------------------------------------
export async function stockPage(
  db,
  loc,
  { q: query = '', page = 1, limit = 30, low = false } = {},
) {
  const [content, col] = TABLE[loc.type];
  const like = `%${String(query).trim().toLowerCase().replace(/[%_]/g, '')}%`;
  const conds = [];
  const params = [];
  if (query) {
    conds.push("(LOWER(p.name) LIKE ? OR LOWER(COALESCE(v.sku, '')) LIKE ?)");
    params.push(like, like);
  }
  if (low)
    conds.push('COALESCE(s.stock, 0) < COALESCE(l.min_qty, 0) AND COALESCE(l.min_qty, 0) > 0');
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const from = `FROM product_variants v JOIN products p ON p.id = v.product_id
    LEFT JOIN ${content} s ON s.variant_id = v.id AND s.${col} = ?
    LEFT JOIN stock_levels l ON l.variant_id = v.id AND l.loc_type = ? AND l.loc_id = ?
    LEFT JOIN product_expiry e ON e.product_id = p.id ${where}`;
  const base = [loc.id, loc.type, loc.id, ...params];
  const rows = await db.all(
    `SELECT v.id AS variant_id, p.id AS product_id, p.name, v.size, v.color, v.extra, v.sku, COALESCE(s.stock, 0) AS stock,
            COALESCE(l.min_qty, 0) AS min_qty, COALESCE(l.target_qty, 0) AS target_qty, CASE WHEN e.product_id IS NULL THEN 0 ELSE 1 END AS has_expiry,
            COALESCE(v.cost_price, p.cost_price) AS cost
     ${from} ORDER BY p.name, v.color, v.size LIMIT ? OFFSET ?`,
    [...base, limit, (page - 1) * limit],
  );
  const total = Number((await db.first(`SELECT COUNT(*) AS n ${from}`, base))?.n || 0);
  // expiry products carry their batches, so the screen can show and count them without more requests
  const ids = rows.filter((row) => row.has_expiry).map((row) => row.variant_id);
  const bs = ids.length
    ? await db.all(
        `SELECT id, variant_id, batch_no, expiry_date, qty, status FROM stock_batches WHERE loc_type = ? AND loc_id = ? AND variant_id IN (${inList(ids.length)}) AND status IN ('active', 'quarantine') AND qty > 0 ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date`,
        [loc.type, loc.id, ...ids],
      )
    : [];
  return {
    items: rows.map((row) => ({
      ...row,
      extra: parseExtra(row.extra),
      stock: Number(row.stock),
      has_expiry: !!row.has_expiry,
      batches: bs
        .filter((item) => item.variant_id === row.variant_id)
        .map((item) => ({ ...item, qty: Number(item.qty) })),
    })),
    total,
    page,
    limit,
  };
}
export const batchesOf = (db, loc, variantId) =>
  db.all(
    `SELECT id, batch_no, expiry_date, qty, unit_cost, status, received_at FROM stock_batches WHERE loc_type = ? AND loc_id = ? AND variant_id = ? AND status IN ('active', 'quarantine') AND qty > 0
   ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END, expiry_date`,
    [loc.type, loc.id, variantId],
  );

// ---- items picker for forms (any variant, with the stock here) ------------------------------------------------------------------------
export async function findItems(db, loc, query, { page = 1, limit = 30 } = {}) {
  const size = Math.min(50, Math.max(1, Number(limit) || 30));
  const result = await stockPage(db, loc, {
    q: query,
    page: Math.max(1, Number(page) || 1),
    limit: size,
  });
  return { items: result.items, total: result.total };
}

// ---- receiving ----------------------------------------------------------------------------------------------------------------------------
export async function receive(db, actor, body = {}) {
  const loc = await useLocation(db, actor, body.loc_type, body.loc_id);
  if (!loc.active) throw badRequest('This location is switched off.');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw badRequest('Add at least one item.');
  if (items.length > 200) throw badRequest('Too many rows at once');
  const supplier = text(body.supplier, 'Supplier', 100);
  const reference = text(body.reference, 'Reference', 60);
  const note = text(body.note, 'Note', 300);
  const known = new Map(
    (
      await db.all(
        `SELECT v.id, p.name, v.size, v.color FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${inList(items.length)})`,
        items.map((item) => String(item.variant_id)),
      )
    ).map((item) => [item.id, item]),
  );
  const tracked = await ledger.trackedSet(
    db,
    items.map((item) => String(item.variant_id)),
  );
  const id = newId();
  const number = await ledger.docNumber(db, 'RC', 'stock_receipts');
  const now = nowIso();
  const who = by(actor);
  const clean = items.map((item, index) => {
    const row = known.get(String(item.variant_id));
    if (!row)
      throw badRequest(`Row ${index + 1}: that item does not exist any more. Reload the page.`);
    const qty = whole(item.qty, `Row ${index + 1}: quantity`, { min: 1, max: 1_000_000 });
    const unitCost =
      item.unit_cost === '' || item.unit_cost === null || item.unit_cost === undefined
        ? null
        : whole(item.unit_cost, `Row ${index + 1}: unit cost`, { min: 0, max: 100_000_000 });
    let expiry = null;
    if (tracked.has(row.id)) {
      expiry = typeof item.expiry_date === 'string' ? item.expiry_date.trim() : '';
      if (!expiry)
        throw badRequest(
          `Row ${index + 1}: ${row.name} has an expiry date, so enter the expiry date of this delivery.`,
        );
      if (!validDate(expiry))
        throw badRequest(`Row ${index + 1}: the expiry date must look like 2027-03-31.`);
      if (expiry < ledger.today())
        throw badRequest(
          `Row ${index + 1}: ${row.name} has already expired (${expiry}). Do not receive it; write it off or return it to the supplier.`,
        );
    }
    return {
      variant_id: row.id,
      qty,
      unitCost,
      batchNo: tracked.has(row.id)
        ? text(item.batch_no, `Row ${index + 1}: batch number`, 40)
        : null,
      expiry,
    };
  });
  const stmts = [
    [
      'INSERT INTO stock_receipts (id, number, loc_type, loc_id, supplier, reference, note, by_user, by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, number, loc.type, loc.id, supplier, reference, note, who.id, who.name, now],
    ],
  ];
  for (const item of clean) {
    stmts.push([
      'INSERT INTO stock_receipt_items (receipt_id, variant_id, qty, unit_cost, batch_no, expiry_date) VALUES (?, ?, ?, ?, ?, ?)',
      [id, item.variant_id, item.qty, item.unitCost, item.batchNo, item.expiry],
    ]);
    let batchId = null;
    if (tracked.has(item.variant_id)) {
      const batch = ledger.newBatch({
        loc,
        variantId: item.variant_id,
        qty: item.qty,
        batchNo: item.batchNo,
        expiry: item.expiry,
        unitCost: item.unitCost,
        supplier,
      });
      batchId = batch.id;
      stmts.push(batch.stmt);
    }
    stmts.push(
      ...ledger.applyStock({
        loc,
        variantId: item.variant_id,
        delta: item.qty,
        kind: 'receive',
        ref: { type: 'receipt', id },
        batchId,
        unitCost: item.unitCost,
        note: supplier ? `From ${supplier}` : null,
        by: who,
      }),
    );
    if (body.update_cost && item.unitCost !== null)
      stmts.push([
        'UPDATE product_variants SET cost_price = ? WHERE id = ?',
        [item.unitCost, item.variant_id],
      ]);
  }
  await db.batch(stmts);
  return {
    receipt: {
      id,
      number,
      loc_type: loc.type,
      loc_id: loc.id,
      items: clean.length,
      units: clean.reduce((total, item) => total + item.qty, 0),
    },
  };
}
export async function listReceipts(db, actor, { loc_type, loc_id, page = 1, limit = 20 } = {}) {
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('r.loc_type = ? AND r.loc_id = ?');
    params.push(actor.loc.type, actor.loc.id);
  } else if (loc_type && loc_id) {
    where.push('r.loc_type = ? AND r.loc_id = ?');
    params.push(loc_type, loc_id);
  }
  const currentWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await db.all(
    `SELECT r.*, (SELECT COUNT(*) FROM stock_receipt_items i WHERE i.receipt_id = r.id) AS lines, (SELECT COALESCE(SUM(qty), 0) FROM stock_receipt_items i WHERE i.receipt_id = r.id) AS units,
    (SELECT COALESCE(SUM(qty * COALESCE(unit_cost, 0)), 0) FROM stock_receipt_items i WHERE i.receipt_id = r.id) AS value FROM stock_receipts r ${currentWhere} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  const total = Number(
    (await db.first(`SELECT COUNT(*) AS n FROM stock_receipts r ${currentWhere}`, params))?.n || 0,
  );
  return { items: rows, total, page, limit };
}

// ---- minimum levels and suggestions ----------------------------------------------------------------------------------------------------------
export async function saveLevels(db, actor, body = {}) {
  const loc = await useLocation(db, actor, body.loc_type, body.loc_id);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw badRequest('Nothing to save');
  if (items.length > 500) throw badRequest('Too many rows at once');
  const known = new Set(
    (
      await db.all(
        `SELECT id FROM product_variants WHERE id IN (${inList(items.length)})`,
        items.map((item) => String(item.variant_id)),
      )
    ).map((item) => item.id),
  );
  const rows = items
    .map((item, index) => {
      const min = whole(item.min_qty ?? 0, `Row ${index + 1}: minimum`, { max: 1_000_000 });
      const target = whole(item.target_qty ?? 0, `Row ${index + 1}: top up to`, { max: 1_000_000 });
      if (target && target < min)
        throw badRequest(`Row ${index + 1}: "top up to" cannot be lower than the minimum.`);
      return { variant_id: String(item.variant_id), min, target };
    })
    .filter((item) => known.has(item.variant_id));
  if (!rows.length) throw badRequest('Those items do not exist any more. Reload the page.');
  await db.batch(
    rows.map((row) => [
      'INSERT INTO stock_levels (loc_type, loc_id, variant_id, min_qty, target_qty) VALUES (?, ?, ?, ?, ?) ON CONFLICT (loc_type, loc_id, variant_id) DO UPDATE SET min_qty = excluded.min_qty, target_qty = excluded.target_qty',
      [loc.type, loc.id, row.variant_id, row.min, row.target],
    ]),
  );
  return { saved: rows.length };
}
// Items below their minimum, with how many to ask for and what the central warehouse has. The manager decides: nothing is requested by itself.
export async function suggestions(db, actor, { loc_type, loc_id } = {}) {
  const loc = await useLocation(db, actor, loc_type, loc_id);
  const [content, col] = TABLE[loc.type];
  const rows = await db.all(
    `SELECT v.id AS variant_id, p.name, v.size, v.color, v.extra, v.sku, COALESCE(s.stock, 0) AS stock, l.min_qty, l.target_qty
     FROM stock_levels l JOIN product_variants v ON v.id = l.variant_id JOIN products p ON p.id = v.product_id LEFT JOIN ${content} s ON s.variant_id = v.id AND s.${col} = l.loc_id
     WHERE l.loc_type = ? AND l.loc_id = ? AND l.min_qty > 0 AND COALESCE(s.stock, 0) < l.min_qty ORDER BY p.name, v.color, v.size LIMIT 200`,
    [loc.type, loc.id],
  );
  const central = await db.first(
    'SELECT id, name FROM warehouses WHERE is_central = 1 AND is_active = 1',
  );
  const have = new Map();
  if (central && rows.length)
    for (const item of await db.all(
      `SELECT variant_id, stock FROM warehouse_stock WHERE warehouse_id = ? AND variant_id IN (${inList(rows.length)})`,
      [central.id, ...rows.map((row) => row.variant_id)],
    ))
      have.set(item.variant_id, Number(item.stock));
  const open = new Map();
  for (const item of await db.all(
    `SELECT i.variant_id, SUM(COALESCE(i.qty_approved, i.qty_requested) - COALESCE(i.qty_received, 0)) AS n FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id WHERE t.to_type = ? AND t.to_id = ? AND t.status IN ('requested', 'approved', 'dispatched') GROUP BY i.variant_id`,
    [loc.type, loc.id],
  ))
    open.set(item.variant_id, Number(item.n));
  return {
    source: central || null,
    items: rows.map((row) => {
      const stock = Number(row.stock);
      const target = Math.max(Number(row.target_qty), Number(row.min_qty));
      return {
        variant_id: row.variant_id,
        name: row.name,
        size: row.size,
        color: row.color,
        extra: parseExtra(row.extra),
        sku: row.sku,
        stock,
        min_qty: Number(row.min_qty),
        target_qty: target,
        suggested: Math.max(1, target - stock),
        on_the_way: open.get(row.variant_id) || 0,
        source_stock: have.get(row.variant_id) ?? null,
      };
    }),
  };
}

// ---- movement history (the stock card) -----------------------------------------------------------------------------------------------------
export async function movements(db, actor, query = {}) {
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('m.loc_type = ? AND m.loc_id = ?');
    params.push(actor.loc.type, actor.loc.id);
  } else if (query.loc_type && query.loc_id) {
    where.push('m.loc_type = ? AND m.loc_id = ?');
    params.push(query.loc_type, query.loc_id);
  }
  if (query.variant_id) {
    where.push('m.variant_id = ?');
    params.push(query.variant_id);
  }
  if (query.kind) {
    where.push('m.kind = ?');
    params.push(query.kind);
  }
  if (query.from && validDate(query.from)) {
    where.push('m.at >= ?');
    params.push(`${query.from}T00:00:00.000Z`);
  }
  if (query.to && validDate(query.to)) {
    where.push('m.at <= ?');
    params.push(`${query.to}T23:59:59.999Z`);
  }
  const currentWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Number(query.limit) || 30);
  const rows = await db.all(
    `SELECT m.*, p.name, v.size, v.color, v.extra, b.batch_no, b.expiry_date,
            CASE m.loc_type WHEN 'branch' THEN (SELECT name FROM branches WHERE id = m.loc_id) ELSE (SELECT name FROM warehouses WHERE id = m.loc_id) END AS loc_name
     FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id JOIN products p ON p.id = v.product_id LEFT JOIN stock_batches b ON b.id = m.batch_id
     ${currentWhere} ORDER BY m.at DESC, m.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  const total = Number(
    (await db.first(`SELECT COUNT(*) AS n FROM stock_movements m ${currentWhere}`, params))?.n || 0,
  );
  return {
    items: rows.map((row) => ({ ...row, extra: parseExtra(row.extra) })),
    total,
    page,
    limit,
  };
}

// ---- write-offs --------------------------------------------------------------------------------------------------------------------------------
async function costOf(db, variantId, batch) {
  if (batch?.unit_cost != null) return Number(batch.unit_cost);
  const row = await db.first(
    'SELECT COALESCE(v.cost_price, p.cost_price) AS c FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?',
    [variantId],
  );
  return row?.c != null ? Number(row.c) : 0;
}
// Takes the units out (stock, batch, ledger). Used when a write-off, or a count that found fewer, is approved.
async function removeStatements(db, value, who, kind = 'writeoff') {
  const loc = { type: value.loc_type, id: value.loc_id };
  const batch = value.batch_id
    ? await db.first('SELECT * FROM stock_batches WHERE id = ?', [value.batch_id])
    : null;
  const stmts = [];
  const qty = Number(value.qty);
  if (batch) {
    if (Number(batch.qty) < qty)
      throw conflict(
        `That batch has only ${batch.qty} left now. Reject this request or ask for a smaller one.`,
      );
    stmts.push(
      ...ledger.failIf('COALESCE((SELECT qty FROM stock_batches WHERE id = ?), 0) < ?', [
        batch.id,
        qty,
      ]),
      ['UPDATE stock_batches SET qty = qty - ? WHERE id = ?', [qty, batch.id]],
    );
  }
  if (batch && batch.status !== 'active') {
    // already out of the shelf stock (quarantine): the ledger just records what happened to it
    stmts.push(
      ledger.movementStmt({
        loc,
        variantId: value.variant_id,
        delta: 0,
        kind,
        ref: { type: 'adjustment', id: value.id },
        batchId: batch.id,
        unitCost: value.unit_cost,
        note: `${qty} written off from quarantine (${value.reason})`,
        by: who,
      }),
    );
  } else {
    const have = await ledger.stockOf(db, loc, value.variant_id);
    if (have < qty)
      throw conflict(`Only ${have} left here now. Reject this request or ask for a smaller one.`);
    stmts.push(
      ...ledger.applyStock({
        loc,
        variantId: value.variant_id,
        delta: -qty,
        kind,
        ref: { type: 'adjustment', id: value.id },
        batchId: batch?.id,
        unitCost: value.unit_cost,
        note: kind === 'count' ? value.note || 'Stock count' : value.reason,
        by: who,
      }),
    );
  }
  if (batch)
    stmts.push(
      [
        'UPDATE stock_batches SET status = ? WHERE id = ? AND qty <= 0 AND status = ?',
        ['closed', batch.id, 'active'],
      ],
      [
        'UPDATE stock_batches SET status = ? WHERE id = ? AND qty <= 0 AND status = ?',
        ['closed', batch.id, 'quarantine'],
      ],
    );
  return stmts;
}

export async function writeOff(db, actor, body = {}) {
  const loc = await useLocation(db, actor, body.loc_type, body.loc_id);
  const variantId = String(body.variant_id || '');
  const record = await db.first(
    'SELECT v.id, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = ?',
    [variantId],
  );
  if (!record) throw badRequest('Choose an item.');
  const qty = whole(body.qty, 'Quantity', { min: 1, max: 1_000_000 });
  const reason = REASONS.includes(body.reason) ? body.reason : null;
  if (!reason) throw badRequest('Choose why these items are being written off.');
  const bearer = BEARERS.includes(body.bearer) ? body.bearer : 'store';
  const note = text(body.note, 'Note', 300);
  if (reason === 'other' && !note)
    throw badRequest('Say what happened, so the owner can check it.');
  const photo = text(body.photo_url, 'Photo', 500);
  if (photo && !/^(https?:\/\/|\/)/.test(photo))
    throw badRequest('The photo link does not look right.');
  const tracked = (await ledger.trackedSet(db, [variantId])).has(variantId);
  let batch = null;
  if (tracked) {
    if (!body.batch_id)
      throw badRequest(`Choose the batch of ${record.name} that is being written off.`);
    batch = await db.first(
      'SELECT * FROM stock_batches WHERE id = ? AND variant_id = ? AND loc_type = ? AND loc_id = ?',
      [String(body.batch_id), variantId, loc.type, loc.id],
    );
    if (!batch || !['active', 'quarantine'].includes(batch.status))
      throw badRequest('That batch is not here any more.');
    if (Number(batch.qty) < qty) throw badRequest(`That batch has only ${batch.qty}.`);
  } else {
    const have = await ledger.stockOf(db, loc, variantId);
    if (have < qty) throw badRequest(`Only ${have} in stock here.`);
  }
  const unitCost = await costOf(db, variantId, batch);
  const value = unitCost * qty;
  const settings = await getSettings(db);
  const auto = isAdmin(actor) || (settings.writeoff_limit > 0 && value <= settings.writeoff_limit);
  const id = newId();
  const number = await ledger.docNumber(db, 'WO', 'stock_adjustments');
  const who = by(actor);
  const now = nowIso();
  const row = {
    id,
    loc_type: loc.type,
    loc_id: loc.id,
    variant_id: variantId,
    batch_id: batch?.id || null,
    qty,
    reason,
    unit_cost: unitCost,
  };
  const stmts = [
    [
      `INSERT INTO stock_adjustments (id, number, loc_type, loc_id, variant_id, batch_id, kind, reason, bearer, qty, unit_cost, value, note, photo_url, status, created_by, created_name, decided_by, decided_name, decided_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'writeoff', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        number,
        loc.type,
        loc.id,
        variantId,
        row.batch_id,
        reason,
        bearer,
        qty,
        unitCost,
        value,
        note,
        photo,
        auto ? 'approved' : 'pending',
        who.id,
        who.name,
        auto ? who.id : null,
        auto ? (isAdmin(actor) ? who.name : 'Auto (under the limit)') : null,
        auto ? now : null,
        now,
      ],
    ],
  ];
  if (auto)
    stmts.push(
      ...(await removeStatements(
        db,
        row,
        auto && !isAdmin(actor) ? { id: null, name: `${who.name} (auto-approved)` } : who,
      )),
    );
  await db.batch(stmts);
  return { adjustment: await getAdjustment(db, id) };
}
const ADJ_SELECT = `SELECT a.*, p.name, v.size, v.color, v.extra, b.batch_no, b.expiry_date,
  CASE a.loc_type WHEN 'branch' THEN (SELECT name FROM branches WHERE id = a.loc_id) ELSE (SELECT name FROM warehouses WHERE id = a.loc_id) END AS loc_name
  FROM stock_adjustments a JOIN product_variants v ON v.id = a.variant_id JOIN products p ON p.id = v.product_id LEFT JOIN stock_batches b ON b.id = a.batch_id`;
const shapeAdj = (result) => result && { ...result, extra: parseExtra(result.extra) };
const getAdjustment = async (db, id) =>
  shapeAdj(await db.first(`${ADJ_SELECT} WHERE a.id = ?`, [id]));

export async function listAdjustments(db, actor, query = {}) {
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('a.loc_type = ? AND a.loc_id = ?');
    params.push(actor.loc.type, actor.loc.id);
  } else if (query.loc_type && query.loc_id) {
    where.push('a.loc_type = ? AND a.loc_id = ?');
    params.push(query.loc_type, query.loc_id);
  }
  if (query.status) {
    where.push('a.status = ?');
    params.push(query.status);
  }
  if (query.kind) {
    where.push('a.kind = ?');
    params.push(query.kind);
  }
  const currentWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Number(query.limit) || 20);
  const rows = await db.all(
    `${ADJ_SELECT} ${currentWhere} ORDER BY CASE a.status WHEN 'pending' THEN 0 ELSE 1 END, a.created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  const total = Number(
    (await db.first(`SELECT COUNT(*) AS n FROM stock_adjustments a ${currentWhere}`, params))?.n ||
      0,
  );
  const pending = Number(
    (await db.first("SELECT COUNT(*) AS n FROM stock_adjustments WHERE status = 'pending'"))?.n ||
      0,
  );
  return { items: rows.map(shapeAdj), total, page, limit, pending };
}
// Only the owner decides. Approving takes the units out; rejecting leaves everything as it was.
export async function decideAdjustment(db, actor, id, action, note) {
  if (!isAdmin(actor)) throw forbidden('Only the owner can approve or reject this.');
  const row = await db.first('SELECT * FROM stock_adjustments WHERE id = ?', [id]);
  if (!row) throw notFound('Request not found');
  if (row.status !== 'pending') throw badRequest('This was already decided.');
  const who = by(actor);
  const now = nowIso();
  if (action === 'reject') {
    const number = text(note, 'Reason', 300, true);
    await db.run(
      "UPDATE stock_adjustments SET status = 'rejected', decided_by = ?, decided_name = ?, decided_at = ?, note = COALESCE(note || ' · ', '') || ? WHERE id = ? AND status = 'pending'",
      [who.id, who.name, now, `Rejected: ${number}`, id],
    );
  } else if (action === 'approve') {
    await db.batch([
      ...ledger.failIf(
        "EXISTS (SELECT 1 FROM stock_adjustments WHERE id = ? AND status <> 'pending')",
        [id],
      ),
      [
        "UPDATE stock_adjustments SET status = 'approved', decided_by = ?, decided_name = ?, decided_at = ? WHERE id = ?",
        [who.id, who.name, now, id],
      ],
      ...(await (row.kind === 'count'
        ? removeStatements(db, { ...row, qty: -row.qty }, who, 'count')
        : removeStatements(db, row, who))),
    ]);
  } else throw badRequest('Unknown action');
  return { adjustment: await getAdjustment(db, id) };
}

// ---- stock counts ------------------------------------------------------------------------------------------------------------------------------------
// items: [{ variant_id, counted, batch_id? }]. The difference to the system's number is posted as a signed correction.
// Finding more stock is always accepted. Finding less is accepted at once for the owner and for small amounts (the write-off limit);
// a bigger shortfall counted by staff waits for the owner, like a write-off, and nothing changes until the owner approves.
export async function count(db, actor, body = {}) {
  const loc = await useLocation(db, actor, body.loc_type, body.loc_id);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw badRequest('Enter at least one counted number.');
  if (items.length > 500) throw badRequest('Too many rows at once');
  const note = text(body.note, 'Note', 300);
  const ids = items.map((item) => String(item.variant_id));
  const known = new Map(
    (
      await db.all(
        `SELECT v.id, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${inList(ids.length)})`,
        ids,
      )
    ).map((item) => [item.id, item]),
  );
  const tracked = await ledger.trackedSet(db, ids);
  const settings = await getSettings(db);
  const waiting = new Set(
    (
      await db.all(
        `SELECT variant_id, batch_id FROM stock_adjustments WHERE kind = 'count' AND status = 'pending' AND loc_type = ? AND loc_id = ? AND variant_id IN (${inList(ids.length)})`,
        [loc.type, loc.id, ...ids],
      )
    ).map((item) => `${item.variant_id}:${item.batch_id || ''}`),
  );
  const who = by(actor);
  const now = nowIso();
  const stmts = [];
  let changed = 0;
  let held = 0;
  const seen = new Set();
  for (const [name, value] of items.entries()) {
    const place = known.get(String(value.variant_id));
    if (!place)
      throw badRequest(`Row ${name + 1}: that item does not exist any more. Reload the page.`);
    const counted = whole(value.counted, `${place.name}: counted number`, {
      min: 0,
      max: 1_000_000,
    });
    let batch = null;
    let system;
    if (tracked.has(place.id)) {
      if (!value.batch_id)
        throw badRequest(`${place.name} has an expiry date: count each batch separately.`);
      batch = await db.first(
        "SELECT * FROM stock_batches WHERE id = ? AND variant_id = ? AND loc_type = ? AND loc_id = ? AND status = 'active'",
        [String(value.batch_id), place.id, loc.type, loc.id],
      );
      if (!batch)
        throw badRequest(`${place.name}: that batch is not here any more. Reload the page.`);
      system = Number(batch.qty);
    } else system = await ledger.stockOf(db, loc, place.id);
    const key = `${place.id}:${batch?.id || ''}`;
    if (seen.has(key)) throw badRequest(`${place.name} is in the list twice.`);
    seen.add(key);
    if (waiting.has(key))
      throw badRequest(
        `${place.name} already has a count waiting for the owner. Wait for the decision before counting it again.`,
      );
    const diff = counted - system;
    if (!diff) continue;
    changed += 1;
    const id = newId();
    const number = await ledger.docNumber(db, 'CT', 'stock_adjustments');
    const unitCost = await costOf(db, place.id, batch);
    const worth = Math.abs(diff) * unitCost;
    const auto =
      isAdmin(actor) ||
      diff > 0 ||
      (settings.writeoff_limit > 0 && worth <= settings.writeoff_limit);
    if (!auto) {
      held += 1;
      stmts.push([
        `INSERT INTO stock_adjustments (id, number, loc_type, loc_id, variant_id, batch_id, kind, reason, bearer, qty, unit_cost, value, note, status, created_by, created_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'count', 'count_correction', 'store', ?, ?, ?, ?, 'pending', ?, ?, ?)`,
        [
          id,
          number,
          loc.type,
          loc.id,
          place.id,
          batch?.id || null,
          diff,
          unitCost,
          worth,
          note,
          who.id,
          who.name,
          now,
        ],
      ]);
      continue;
    }
    stmts.push([
      `INSERT INTO stock_adjustments (id, number, loc_type, loc_id, variant_id, batch_id, kind, reason, bearer, qty, unit_cost, value, note, status, created_by, created_name, decided_by, decided_name, decided_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'count', 'count_correction', 'store', ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?)`,
      [
        id,
        number,
        loc.type,
        loc.id,
        place.id,
        batch?.id || null,
        diff,
        unitCost,
        worth,
        note,
        who.id,
        who.name,
        who.id,
        who.name,
        now,
        now,
      ],
    ]);
    if (batch)
      stmts.push(
        ...ledger.failIf('COALESCE((SELECT qty FROM stock_batches WHERE id = ?), 0) <> ?', [
          batch.id,
          system,
        ]),
        ['UPDATE stock_batches SET qty = ? WHERE id = ?', [counted, batch.id]],
      );
    else
      stmts.push(
        ...ledger.failIf(
          `COALESCE((SELECT stock FROM ${TABLE[loc.type][0]} WHERE ${TABLE[loc.type][1]} = ? AND variant_id = ?), 0) <> ?`,
          [loc.id, place.id, system],
        ),
      );
    stmts.push(
      ...ledger.applyStock({
        loc,
        variantId: place.id,
        delta: diff,
        kind: 'count',
        ref: { type: 'adjustment', id },
        batchId: batch?.id,
        unitCost,
        note: note || 'Stock count',
        by: who,
      }),
    );
    if (batch && counted === 0)
      stmts.push(['UPDATE stock_batches SET status = ? WHERE id = ?', ['closed', batch.id]]);
  }
  if (stmts.length) await db.batch(stmts);
  return { counted: items.length, corrected: changed - held, waiting: held };
}

// ---- expiry ---------------------------------------------------------------------------------------------------------------------------------------------
export async function expiryReport(db, actor, scope = {}) {
  await ledger.sweepExpired(db);
  const settings = await getSettings(db);
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('b.loc_type = ? AND b.loc_id = ?');
    params.push(actor.loc.type, actor.loc.id);
  } else if (scope.loc_type && scope.loc_id) {
    where.push('b.loc_type = ? AND b.loc_id = ?');
    params.push(scope.loc_type, scope.loc_id);
  }
  const currentWhere = where.length ? `AND ${where.join(' AND ')}` : '';
  const limit = new Date(Date.now() + settings.warn_days * 86400000).toISOString().slice(0, 10);
  const rows = await db.all(
    `SELECT b.id, b.variant_id, b.loc_type, b.loc_id, b.batch_no, b.expiry_date, b.qty, b.unit_cost, b.status, b.supplier, p.name, v.size, v.color, v.extra,
            CASE b.loc_type WHEN 'branch' THEN (SELECT name FROM branches WHERE id = b.loc_id) ELSE (SELECT name FROM warehouses WHERE id = b.loc_id) END AS loc_name
     FROM stock_batches b JOIN product_variants v ON v.id = b.variant_id JOIN products p ON p.id = v.product_id
     WHERE b.qty > 0 AND b.status IN ('active', 'quarantine') AND (b.status = 'quarantine' OR (b.expiry_date IS NOT NULL AND b.expiry_date <= ?)) ${currentWhere}
     ORDER BY b.expiry_date LIMIT 500`,
    [limit, ...params],
  );
  const today = ledger.today();
  const shaped = rows.map((row) => ({
    ...row,
    extra: parseExtra(row.extra),
    qty: Number(row.qty),
    days_left: row.expiry_date
      ? Math.round(
          (Date.parse(`${row.expiry_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
            86400000,
        )
      : null,
    value: Number(row.qty) * Number(row.unit_cost || 0),
  }));
  return {
    warn_days: settings.warn_days,
    soon: shaped.filter((item) => item.status === 'active'),
    expired: shaped.filter((item) => item.status === 'quarantine'),
  };
}
// A wrong batch number or date typed at receiving can be corrected (the stock itself never changes here).
export async function updateBatch(db, actor, id, body = {}) {
  const row = await db.first('SELECT * FROM stock_batches WHERE id = ?', [id]);
  if (!row) throw notFound('Batch not found');
  if (!mayUse(actor, { type: row.loc_type, id: row.loc_id })) throw notFound('Batch not found');
  const batchNo =
    body.batch_no === undefined ? row.batch_no : text(body.batch_no, 'Batch number', 40);
  let expiry = row.expiry_date;
  if (body.expiry_date !== undefined) {
    expiry =
      typeof body.expiry_date === 'string' && body.expiry_date.trim()
        ? body.expiry_date.trim()
        : null;
    if (expiry && !validDate(expiry))
      throw badRequest('The expiry date must look like 2027-03-31.');
  }
  await db.run('UPDATE stock_batches SET batch_no = ?, expiry_date = ? WHERE id = ?', [
    batchNo,
    expiry,
    id,
  ]);
  return { batch: await db.first('SELECT * FROM stock_batches WHERE id = ?', [id]) };
}

// "This product has an expiry date" (admin). Turning it on puts the stock that exists today into one batch without a date, per place.
export async function setProductExpiry(db, productId, on) {
  const row = await db.first('SELECT id FROM products WHERE id = ?', [productId]);
  if (!row) throw notFound('Product not found');
  const now = !!(await db.first('SELECT 1 AS x FROM product_expiry WHERE product_id = ?', [
    productId,
  ]));
  if (on === now) return { has_expiry: now };
  if (!on) {
    await db.batch([
      ['DELETE FROM product_expiry WHERE product_id = ?', [productId]],
      [
        `UPDATE stock_batches SET status = 'closed' WHERE status IN ('active', 'quarantine') AND variant_id IN (SELECT id FROM product_variants WHERE product_id = ?)`,
        [productId],
      ],
    ]);
    return { has_expiry: false };
  }
  const stmts = [['INSERT INTO product_expiry (product_id) VALUES (?)', [productId]]];
  const at = nowIso();
  for (const [content, col, type] of [
    ['branch_stock', 'branch_id', 'branch'],
    ['warehouse_stock', 'warehouse_id', 'warehouse'],
  ]) {
    for (const item of await db.all(
      `SELECT s.${col} AS loc_id, s.variant_id, s.stock FROM ${content} s JOIN product_variants v ON v.id = s.variant_id WHERE v.product_id = ? AND s.stock > 0`,
      [productId],
    )) {
      const id = newId();
      stmts.push([
        `INSERT INTO stock_batches (id, variant_id, loc_type, loc_id, batch_no, expiry_date, qty, unit_cost, supplier, status, received_at) VALUES (?, ?, ?, ?, 'Opening stock', NULL, ?, NULL, NULL, 'active', ?)`,
        [id, item.variant_id, type, item.loc_id, Number(item.stock), at],
      ]);
    }
  }
  await db.batch(stmts);
  return { has_expiry: true };
}
export const hasExpiry = async (db, productId) =>
  !!(await db.first('SELECT 1 AS x FROM product_expiry WHERE product_id = ?', [productId]));
