// Stock reports for the owner: what the stock is worth, what is running low, what was lost (and who bears it), what went missing in transit.
import { badRequest } from '../../../shared/lib/http.js';
import { optionText as optText, parseExtra } from '../../../shared/lib/options.js';
import * as ledger from '../../../shared/services/stock/ledger.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const int = (number) => Math.round(Number(number) || 0);
const LOC_NAME = (text, index) =>
  `CASE ${text} WHEN 'branch' THEN (SELECT name FROM branches WHERE id = ${index}) ELSE (SELECT name FROM warehouses WHERE id = ${index}) END`;
function range(currentRange) {
  const to = DATE.test(currentRange.to || '') ? currentRange.to : ledger.today();
  const from = DATE.test(currentRange.from || '')
    ? currentRange.from
    : new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86400000).toISOString().slice(0, 10);
  if (from > to) throw badRequest('The start date is after the end date.');
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 > 365)
    throw badRequest('Pick a range of one year or less.');
  return { from, to, a: `${from}T00:00:00.000Z`, b: `${to}T23:59:59.999Z` };
}
const loc = (scope, item = 'loc') =>
  scope.loc_type && scope.loc_id
    ? { sql: ` AND ${item}_type = ? AND ${item}_id = ?`, params: [scope.loc_type, scope.loc_id] }
    : { sql: '', params: [] };

// what the stock is worth: one row per place, or per item for one place
async function value(db, query) {
  const cost = 'COALESCE(v.cost_price, p.cost_price, 0)';
  const price = 'COALESCE(v.price, p.price)';
  const parts = [
    ['warehouse', 'warehouse_stock', 'warehouse_id'],
    ['branch', 'branch_stock', 'branch_id'],
  ];
  const rows = [];
  for (const [type, text, col] of parts) {
    const records =
      await db.all(`SELECT s.${col} AS id, ${LOC_NAME(`'${type}'`, `s.${col}`)} AS name, COALESCE(SUM(s.stock), 0) AS units, COALESCE(SUM(s.stock * ${cost}), 0) AS cost_value, COALESCE(SUM(s.stock * ${price}), 0) AS retail_value, COUNT(CASE WHEN s.stock > 0 THEN 1 END) AS lines
      FROM ${text} s JOIN product_variants v ON v.id = s.variant_id JOIN products p ON p.id = v.product_id WHERE s.stock > 0 GROUP BY s.${col}`);
    rows.push(
      ...records
        .filter((item) => item.name)
        .map((item) => ({
          type,
          id: item.id,
          name: item.name,
          units: int(item.units),
          cost_value: int(item.cost_value),
          retail_value: int(item.retail_value),
          lines: int(item.lines),
        })),
    );
  }
  const inTransit =
    await db.first(`SELECT COALESCE(SUM(COALESCE(i.qty_sent, 0) - COALESCE(i.qty_received, 0)), 0) AS units, COALESCE(SUM((COALESCE(i.qty_sent, 0) - COALESCE(i.qty_received, 0)) * COALESCE(v.cost_price, p.cost_price, 0)), 0) AS cost_value
    FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE t.status = 'dispatched'`);
  const totals = {
    units: rows.reduce((total, row) => total + row.units, 0),
    cost_value: rows.reduce((total, row) => total + row.cost_value, 0),
    retail_value: rows.reduce((total, row) => total + row.retail_value, 0),
    in_transit_units: int(inTransit?.units),
    in_transit_value: int(inTransit?.cost_value),
  };
  return { rows: rows.sort((left, right) => right.cost_value - left.cost_value), totals };
}

// below the minimum, in every place that set one
async function low(db, query) {
  const where = loc(query, 'l');
  const rows = await db.all(
    `SELECT l.loc_type, l.loc_id, ${LOC_NAME('l.loc_type', 'l.loc_id')} AS loc_name, v.id AS variant_id, p.name, v.size, v.color, v.extra, l.min_qty, l.target_qty,
      COALESCE(CASE l.loc_type WHEN 'branch' THEN (SELECT stock FROM branch_stock WHERE branch_id = l.loc_id AND variant_id = l.variant_id) ELSE (SELECT stock FROM warehouse_stock WHERE warehouse_id = l.loc_id AND variant_id = l.variant_id) END, 0) AS stock
     FROM stock_levels l JOIN product_variants v ON v.id = l.variant_id JOIN products p ON p.id = v.product_id WHERE l.min_qty > 0${where.sql} ORDER BY loc_name, p.name`,
    where.params,
  );
  const items = rows
    .filter((row) => Number(row.stock) < Number(row.min_qty))
    .map((row) => ({
      ...row,
      extra: parseExtra(row.extra),
      option: optText({ size: row.size, color: row.color, extra: parseExtra(row.extra) }, null, {
        sizeFirst: true,
      }),
      stock: int(row.stock),
      min_qty: int(row.min_qty),
      missing: Math.max(int(row.target_qty), int(row.min_qty)) - int(row.stock),
    }));
  return {
    rows: items.slice(0, 500),
    totals: {
      items: items.length,
      places: new Set(items.map((item) => `${item.loc_type}:${item.loc_id}`)).size,
      units_missing: items.reduce((total, item) => total + item.missing, 0),
    },
  };
}

// approved write-offs in a period: by reason, by place, by who bears it
async function losses(db, query) {
  const currentRange = range(query);
  const where = loc(query, 'a');
  const rows = await db.all(
    `SELECT a.id, a.number, a.loc_type, a.loc_id, ${LOC_NAME('a.loc_type', 'a.loc_id')} AS loc_name, a.reason, a.bearer, a.qty, a.value, a.created_name, a.decided_name, a.decided_at, a.created_at, a.note, p.name, v.size, v.color, v.extra
     FROM stock_adjustments a JOIN product_variants v ON v.id = a.variant_id JOIN products p ON p.id = v.product_id
     WHERE a.kind = 'writeoff' AND a.status = 'approved' AND a.decided_at >= ? AND a.decided_at <= ?${where.sql} ORDER BY a.decided_at DESC`,
    [currentRange.a, currentRange.b, ...where.params],
  );
  const group = (key) => {
    const lookup = new Map();
    for (const row of rows) {
      const name = key(row);
      const item = lookup.get(name) || { key: name, qty: 0, value: 0, count: 0 };
      item.qty += int(row.qty);
      item.value += int(row.value);
      item.count += 1;
      lookup.set(name, item);
    }
    return [...lookup.values()].sort((left, right) => right.value - left.value);
  };
  const bearer = group((item) => item.bearer || 'store');
  return {
    from: currentRange.from,
    to: currentRange.to,
    rows: rows.slice(0, 500).map((row) => ({
      ...row,
      extra: parseExtra(row.extra),
      option: optText({ size: row.size, color: row.color, extra: parseExtra(row.extra) }, null, {
        sizeFirst: true,
      }),
    })),
    by_reason: group((item) => item.reason),
    by_place: group((item) => item.loc_name || 'Removed place'),
    by_bearer: bearer,
    totals: {
      count: rows.length,
      qty: rows.reduce((total, row) => total + int(row.qty), 0),
      value: rows.reduce((total, row) => total + int(row.value), 0),
      store: bearer.find((item) => item.key === 'store')?.value || 0,
      supplier: bearer.find((item) => item.key === 'supplier')?.value || 0,
    },
    pending: int(
      (
        await db.first(
          "SELECT COUNT(*) AS n FROM stock_adjustments WHERE status = 'pending' AND kind = 'writeoff'",
        )
      )?.n,
    ),
  };
}

// transfers where less arrived than was sent
async function discrepancies(db, query) {
  const currentRange = range(query);
  const rows = await db.all(
    `SELECT t.id, t.number, t.updated_at AS at, t.from_type, t.from_id, t.to_type, t.to_id, ${LOC_NAME('t.from_type', 't.from_id')} AS from_name, ${LOC_NAME('t.to_type', 't.to_id')} AS to_name,
      i.variant_id, i.qty_sent, i.qty_received, p.name, v.size, v.color, v.extra, COALESCE(v.cost_price, p.cost_price, 0) AS cost
     FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
     WHERE t.status = 'received' AND COALESCE(i.qty_received, 0) < COALESCE(i.qty_sent, 0) AND t.updated_at >= ? AND t.updated_at <= ? ORDER BY t.updated_at DESC`,
    [currentRange.a, currentRange.b],
  );
  const out = rows.map((row) => ({
    ...row,
    extra: parseExtra(row.extra),
    option: optText({ size: row.size, color: row.color, extra: parseExtra(row.extra) }, null, {
      sizeFirst: true,
    }),
    short: int(row.qty_sent) - int(row.qty_received),
    value: (int(row.qty_sent) - int(row.qty_received)) * int(row.cost),
  }));
  const sent = int(
    (
      await db.first(
        "SELECT COALESCE(SUM(i.qty_sent), 0) AS n FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id WHERE t.status = 'received' AND t.updated_at >= ? AND t.updated_at <= ?",
        [currentRange.a, currentRange.b],
      )
    )?.n,
  );
  return {
    from: currentRange.from,
    to: currentRange.to,
    rows: out.slice(0, 500),
    totals: {
      lines: out.length,
      transfers: new Set(out.map((item) => item.id)).size,
      short: out.reduce((total, item) => total + item.short, 0),
      value: out.reduce((total, item) => total + item.value, 0),
      sent,
    },
  };
}

export const REPORTS = { value, low, losses, discrepancies };
export async function run(db, type, query = {}) {
  if (!REPORTS[type]) throw badRequest('Unknown report');
  return { report: type, ...(await REPORTS[type](db, query)) };
}
