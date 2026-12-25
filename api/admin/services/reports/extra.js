// More reports, built from what the shop already records: when you sell, new vs returning customers, write-offs, transfers,
// cash drawer shifts and expiry risk. reports.js hands over the helpers it shares (reading orders, the customer key, periods).
import { nowIso } from '../../../shared/lib/ids.js';
import { optionText as optText } from '../../../shared/lib/options.js';
import { DAY, int, pct, sum } from './math.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const REASONS = {
  expired: 'Expired',
  damaged: 'Damaged',
  lost: 'Lost',
  theft: 'Theft',
  returned_to_supplier: 'Returned to supplier',
  other: 'Other',
};

// Names of branches and warehouses, so a row can say "Gulberg Branch" instead of an id.
async function places(db) {
  const [value, where] = await Promise.all([
    db.all('SELECT id, name FROM branches').catch(() => []),
    db.all('SELECT id, name FROM warehouses').catch(() => []),
  ]);
  const map = new Map();
  for (const item of [...value, ...where]) map.set(item.id, item.name);
  return (id) => map.get(id) || 'Unknown place';
}
const itemName = (item) =>
  [item.name, optText(item, null, { sizeFirst: true })].filter(Boolean).join(' · ');
const ITEM_JOIN =
  'JOIN product_variants v ON v.id = a.variant_id JOIN products p ON p.id = v.product_id';

export function buildExtra({ loadOrders, customerKey, bucketKey }) {
  // ---- when do you sell: weekday x hour -------------------------------------------------------------------------------------
  async function when(db, range, filters) {
    const orders = await loadOrders(db, range, filters);
    const cell = (data, item) => ({ day: data, hour: item, orders: 0, sales: 0 });
    const grid = DAYS.flatMap((_, index) =>
      Array.from({ length: 24 }, (__, position) => cell(index, position)),
    );
    for (const order of orders) {
      const date = new Date(Date.parse(order.created_at) + range.tz * 60000);
      const item = grid[((date.getUTCDay() + 6) % 7) * 24 + date.getUTCHours()];
      item.orders += 1;
      item.sales += order.total;
    }
    const by_day = DAYS.map((name, index) => {
      const cs = grid.filter((item) => item.day === index);
      return {
        day: index,
        name,
        orders: sum(cs, (item) => item.orders),
        sales: sum(cs, (item) => item.sales),
      };
    });
    const by_hour = Array.from({ length: 24 }, (_, index) => {
      const cs = grid.filter((item) => item.hour === index);
      return {
        hour: index,
        orders: sum(cs, (item) => item.orders),
        sales: sum(cs, (item) => item.sales),
      };
    });
    const top = (rows, key) =>
      rows.reduce(
        (accumulator, row) => (row[key] > (accumulator?.[key] ?? 0) ? row : accumulator),
        null,
      );
    return {
      grid,
      by_day,
      by_hour,
      totals: { orders: orders.length, sales: sum(orders, (order) => order.total) },
      best: { day: top(by_day, 'sales'), hour: top(by_hour, 'sales'), slot: top(grid, 'sales') },
    };
  }

  // ---- new vs returning customers ---------------------------------------------------------------------------------------------
  async function newReturning(db, range, filters) {
    const orders = await loadOrders(db, range, filters);
    const all = await db.all(
      "SELECT id, user_id, phone, created_at AS first FROM orders WHERE status NOT IN ('cancelled', 'returned')",
    );
    const first = new Map();
    for (const item of all) {
      const currentCustomerKey = customerKey(item);
      if (!first.has(currentCustomerKey) || item.first < first.get(currentCustomerKey))
        first.set(currentCustomerKey, item.first);
    }
    const buckets = new Map();
    const put = (key) => {
      if (!buckets.has(key))
        buckets.set(key, {
          key,
          orders: 0,
          sales: 0,
          new_customers: 0,
          returning_customers: 0,
          new_sales: 0,
          returning_sales: 0,
          _n: new Set(),
          _r: new Set(),
        });
      return buckets.get(key);
    };
    for (
      let counter = Date.parse(`${range.from}T00:00:00Z`);
      counter <= Date.parse(`${range.to}T00:00:00Z`);
      counter += DAY
    )
      put(bucketKey(new Date(counter).toISOString().slice(0, 10), filters.group));
    const seen = new Set();
    for (const order of orders) {
      const currentCustomerKey = customerKey(order);
      const isNew = (first.get(currentCustomerKey) ?? order.created_at) >= range.a;
      const currentPut = put(bucketKey(range.dayOf(order.created_at), filters.group));
      currentPut.orders += 1;
      currentPut.sales += order.total;
      (isNew ? currentPut._n : currentPut._r).add(currentCustomerKey);
      if (isNew) currentPut.new_sales += order.total;
      else currentPut.returning_sales += order.total;
      seen.add(currentCustomerKey);
    }
    const trend = [...buckets.values()]
      .sort((left, right) => left.key.localeCompare(right.key))
      .map(({ _n, _r, ...value }) => ({
        ...value,
        new_customers: _n.size,
        returning_customers: _r.size,
      }));
    const newN = [...seen].filter((item) => (first.get(item) ?? '') >= range.a).length;
    const retN = seen.size - newN;
    const newSales = sum(trend, (value) => value.new_sales);
    const retSales = sum(trend, (value) => value.returning_sales);
    return {
      trend,
      group: filters.group,
      totals: {
        customers: seen.size,
        new_customers: newN,
        returning_customers: retN,
        repeat_rate: pct(retN, seen.size),
        new_sales: newSales,
        returning_sales: retSales,
        returning_share: pct(retSales, newSales + retSales),
      },
    };
  }

  // ---- write-offs and losses ------------------------------------------------------------------------------------------------
  async function writeoffs(db, range, filters) {
    const where = ["a.kind = 'writeoff'", 'a.created_at >= ?', 'a.created_at < ?'];
    const params = [range.a, range.b];
    if (filters.branch && filters.branch !== 'none') {
      where.push('a.loc_id = ?');
      params.push(filters.branch);
    }
    const [rows, name] = await Promise.all([
      db.all(
        `SELECT a.id, a.number, a.loc_id, a.reason, a.bearer, a.qty, a.value, a.status, a.created_at, a.created_name, p.name, v.size, v.color, v.extra
         FROM stock_adjustments a ${ITEM_JOIN} WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC`,
        params,
      ),
      places(db),
    ]);
    const counted = rows.filter((row) => row.status === 'approved');
    const group = (key, label) => {
      const lookup = new Map();
      for (const item of counted) {
        const field = key(item);
        const entry = lookup.get(field) || {
          key: field,
          label: label(field),
          qty: 0,
          value: 0,
          count: 0,
        };
        entry.qty += item.qty;
        entry.value += int(item.value);
        entry.count += 1;
        lookup.set(field, entry);
      }
      const total = sum([...lookup.values()], (item) => item.value);
      return [...lookup.values()]
        .sort((left, right) => right.value - left.value)
        .map((item) => ({ ...item, share: pct(item.value, total) }));
    };
    return {
      totals: {
        count: counted.length,
        units: sum(counted, (item) => item.qty),
        value: sum(counted, (item) => item.value),
        store_value: sum(
          counted.filter((item) => item.bearer !== 'supplier'),
          (item) => item.value,
        ),
        supplier_value: sum(
          counted.filter((item) => item.bearer === 'supplier'),
          (item) => item.value,
        ),
        pending_count: rows.filter((row) => row.status === 'pending').length,
        pending_value: sum(
          rows.filter((row) => row.status === 'pending'),
          (row) => row.value,
        ),
        rejected_count: rows.filter((row) => row.status === 'rejected').length,
      },
      by_reason: group(
        (item) => item.reason,
        (key) => REASONS[key] || key,
      ),
      by_place: group((item) => item.loc_id, name),
      top_items: group(
        (item) => itemName(item),
        (key) => key,
      ).slice(0, 10),
      rows: rows.slice(0, filters.limit).map((row) => ({
        id: row.id,
        number: row.number,
        at: row.created_at,
        place: name(row.loc_id),
        item: itemName(row),
        qty: row.qty,
        value: int(row.value),
        reason: REASONS[row.reason] || row.reason,
        bearer: row.bearer || '',
        status: row.status,
        by: row.created_name || '',
      })),
      total: rows.length,
    };
  }

  // ---- transfers ------------------------------------------------------------------------------------------------------------
  async function transfers(db, range, filters) {
    const where = ['t.created_at >= ?', 't.created_at < ?'];
    const params = [range.a, range.b];
    if (filters.branch && filters.branch !== 'none') {
      where.push('(t.from_id = ? OR t.to_id = ?)');
      params.push(filters.branch, filters.branch);
    }
    const [ts, name] = await Promise.all([
      db.all(
        `SELECT t.id, t.number, t.from_id, t.to_id, t.status, t.created_at, t.updated_at, t.requested_name,
                (SELECT COALESCE(SUM(qty_requested), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS asked,
                (SELECT COALESCE(SUM(qty_sent), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS sent,
                (SELECT COALESCE(SUM(qty_received), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS got
         FROM stock_transfers t WHERE ${where.join(' AND ')} ORDER BY t.created_at DESC`,
        params,
      ),
      places(db),
    ]);
    const STATUSES = ['requested', 'approved', 'dispatched', 'received', 'rejected', 'cancelled'];
    const by_status = STATUSES.map((status) => ({
      status,
      count: ts.filter((item) => item.status === status).length,
    })).filter((item) => item.count);
    const received = ts.filter((item) => item.status === 'received');
    const days = received.map(
      (item) => (Date.parse(item.updated_at) - Date.parse(item.created_at)) / DAY,
    );
    const short = received.filter((item) => item.got < item.sent);
    const routes = new Map();
    for (const item of ts) {
      const text = `${item.from_id}>${item.to_id}`;
      const group = routes.get(text) || {
        key: text,
        from: name(item.from_id),
        to: name(item.to_id),
        count: 0,
        units: 0,
      };
      group.count += 1;
      group.units += item.status === 'received' ? item.got : item.asked;
      routes.set(text, group);
    }
    return {
      totals: {
        count: ts.length,
        open: ts.filter((item) => ['requested', 'approved', 'dispatched'].includes(item.status))
          .length,
        received: received.length,
        units_received: sum(received, (text) => text.got),
        avg_days: days.length
          ? Math.round((sum(days, (day) => day) / days.length) * 10) / 10
          : null,
        short_count: short.length,
        short_units: sum(short, (text) => text.sent - text.got),
        refused: ts.filter((item) => item.status === 'rejected').length,
      },
      by_status,
      routes: [...routes.values()].sort((left, right) => right.count - left.count).slice(0, 10),
      rows: ts.slice(0, filters.limit).map((item) => ({
        id: item.id,
        number: item.number,
        at: item.created_at,
        from: name(item.from_id),
        to: name(item.to_id),
        status: item.status,
        asked: int(item.asked),
        received: int(item.got),
        short: item.status === 'received' && item.got < item.sent ? int(item.sent - item.got) : 0,
        by: item.requested_name || '',
      })),
      total: ts.length,
    };
  }

  // ---- cash drawer shifts -------------------------------------------------------------------------------------------------
  async function shifts(db, range, filters) {
    const where = ['opened_at >= ?', 'opened_at < ?'];
    const params = [range.a, range.b];
    if (filters.branch && filters.branch !== 'none') {
      where.push('branch_id = ?');
      params.push(filters.branch);
    }
    const rows = await db.all(
      `SELECT id, branch_name, cashier_id, cashier_name, opened_at, opening_cash, closed_at, expected_cash, counted_cash, note FROM pos_shifts WHERE ${where.join(' AND ')} ORDER BY opened_at DESC`,
      params,
    );
    const list = rows.map((row) => ({
      id: row.id,
      cashier: row.cashier_name,
      branch: row.branch_name,
      opened_at: row.opened_at,
      closed_at: row.closed_at,
      open: !row.closed_at,
      expected: row.closed_at ? int(row.expected_cash) : null,
      counted: row.closed_at ? int(row.counted_cash) : null,
      variance: row.closed_at ? int(row.counted_cash) - int(row.expected_cash) : null,
      note: row.note || '',
    }));
    const closed = list.filter((item) => !item.open);
    const by = new Map();
    for (const item of closed) {
      const group = by.get(item.cashier) || {
        cashier: item.cashier,
        shifts: 0,
        over: 0,
        short: 0,
        net: 0,
        exact: 0,
      };
      group.shifts += 1;
      if (item.variance > 0) group.over += item.variance;
      else if (item.variance < 0) group.short += -item.variance;
      else group.exact += 1;
      group.net += item.variance;
      by.set(item.cashier, group);
    }
    return {
      totals: {
        shifts: list.length,
        closed: closed.length,
        open: list.length - closed.length,
        exact: closed.filter((item) => item.variance === 0).length,
        over: sum(
          closed.filter((item) => item.variance > 0),
          (item) => item.variance,
        ),
        short: -sum(
          closed.filter((item) => item.variance < 0),
          (item) => item.variance,
        ),
        net: sum(closed, (item) => item.variance),
      },
      by_cashier: [...by.values()].sort((left, right) => right.short - left.short),
      rows: list.slice(0, filters.limit),
      total: list.length,
    };
  }

  // ---- expiry risk ----------------------------------------------------------------------------------------------------------
  async function expiry(db, range, filters) {
    const today = range.dayOf(nowIso());
    const where = ["a.status = 'active'", 'a.qty > 0'];
    const params = [];
    if (filters.branch && filters.branch !== 'none') {
      where.push('a.loc_id = ?');
      params.push(filters.branch);
    }
    const [rows, name] = await Promise.all([
      db.all(
        `SELECT a.id, a.loc_id, a.batch_no, a.expiry_date, a.qty, a.unit_cost, p.name, v.size, v.color, v.extra
         FROM stock_batches a ${ITEM_JOIN} WHERE ${where.join(' AND ')}`,
        params,
      ),
      places(db),
    ]);
    const left = (expiry_date) =>
      Math.round((Date.parse(`${expiry_date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
    const dated = rows
      .filter((row) => row.expiry_date)
      .map((row) => ({
        ...row,
        days: left(row.expiry_date),
        value: row.unit_cost == null ? null : int(row.unit_cost) * row.qty,
      }));
    const BANDS = [
      ['expired', 'Already expired', (data) => data < 0],
      ['week', 'Within 7 days', (data) => data >= 0 && data <= 7],
      ['month', '8 to 30 days', (data) => data > 7 && data <= 30],
      ['quarter', '31 to 90 days', (data) => data > 30 && data <= 90],
      ['later', 'More than 90 days', (data) => data > 90],
    ];
    const bands = BANDS.map(([key, label, test]) => {
      const bs = dated.filter((item) => test(item.days));
      return {
        key,
        label,
        batches: bs.length,
        units: sum(bs, (item) => item.qty),
        value: sum(bs, (item) => item.value || 0),
      };
    });
    const risky = dated.filter((item) => item.days <= 30);
    return {
      today,
      bands,
      totals: {
        at_risk_value: sum(risky, (item) => item.value || 0),
        at_risk_units: sum(risky, (item) => item.qty),
        expired_units: bands[0].units,
        undated_batches: rows.length - dated.length,
        missing_cost: dated.filter((item) => item.value === null && item.days <= 30).length,
      },
      rows: dated
        .filter((item) => item.days <= 90)
        .sort((first, right) => first.days - right.days)
        .slice(0, filters.limit)
        .map((item) => ({
          id: item.id,
          item: itemName(item),
          batch: item.batch_no || '',
          place: name(item.loc_id),
          expiry: item.expiry_date,
          days: item.days,
          qty: item.qty,
          value: item.value,
        })),
      total: dated.filter((item) => item.days <= 90).length,
    };
  }

  return { when, newreturning: newReturning, writeoffs, transfers, shifts, expiry };
}
