// Reports about money coming in: tax, summary, products, categories and payment methods.
import { optionText as optText } from '../../../shared/lib/options.js';
import { DAY, int, pct, sum } from './math.js';
import { getConfig as getTaxConfig } from '../../../shared/services/tax/index.js';
import { loadItems, loadOrders, loadRefunds, orderWhere } from './data.js';
import { kpis, trend } from './measures.js';
import { STATUSES } from './list.js';

// Tax collected, by day (in the shop's time zone), for the orders the filters pick.
export async function taxReport(db, range, filters) {
  const [orders, cfg] = await Promise.all([loadOrders(db, range, filters), getTaxConfig(db)]);
  const days = new Map();
  for (const order of orders) {
    const day = new Date(Date.parse(order.created_at) + range.tz * 60000)
      .toISOString()
      .slice(0, 10);
    const data = days.get(day) || { day, orders: 0, sales: 0, tax: 0 };
    data.orders += 1;
    data.sales += order.total;
    data.tax += order.tax;
    days.set(day, data);
  }
  const rows = [...days.values()].sort((left, right) => (left.day < right.day ? 1 : -1));
  const tax = sum(rows, (row) => row.tax);
  const sales = sum(rows, (row) => row.sales);
  return {
    tax: {
      mode: cfg.mode,
      label: cfg.label,
      authority: cfg.authority,
      rate: cfg.rate,
      includes: cfg.includes,
    },
    rows,
    totals: { orders: orders.length, sales, tax, excluding_tax: sales - tax },
  };
}

// ---- the reports ---------------------------------------------------------------------------------------------------------------------------
export async function summary(db, range, filters) {
  const [orders, items, refunds, all] = await Promise.all([
    loadOrders(db, range, filters),
    loadItems(db, range, filters),
    loadRefunds(db, range, filters),
    loadOrders(db, range, filters, { ignoreStatus: true }),
  ]);
  const currentKpis = kpis(orders, items, refunds);
  const out = {
    kpis: currentKpis,
    trend: trend(range, filters, orders, refunds),
    group: filters.group,
  };
  const byStatus = Object.fromEntries(STATUSES.map((status) => [status, { orders: 0, total: 0 }]));
  for (const item of all) {
    const text = byStatus[item.status] || (byStatus[item.status] = { orders: 0, total: 0 });
    text.orders += 1;
    text.total += item.total;
  }
  out.statuses = byStatus;
  const prod = new Map();
  for (const item of items) {
    const params = prod.get(item.product_id) || {
      product_id: item.product_id,
      name: item.name,
      units: 0,
      revenue: 0,
    };
    params.units += item.qty;
    params.revenue += item.price * item.qty;
    prod.set(item.product_id, params);
  }
  out.top_products = [...prod.values()]
    .sort((left, right) => right.revenue - left.revenue)
    .slice(0, 5);
  const hours = Array.from({ length: 24 }, () => 0);
  for (const order of orders)
    hours[
      Math.floor(
        ((((Date.parse(order.created_at) + range.tz * 60000) % DAY) + DAY) % DAY) / 3600000,
      )
    ] += 1;
  out.busy_hours = hours;
  if (filters.compare) {
    const span = range.days * DAY;
    const prev = {
      ...range,
      a: new Date(Date.parse(range.a) - span).toISOString(),
      b: range.a,
      from: new Date(Date.parse(`${range.from}T00:00:00Z`) - span).toISOString().slice(0, 10),
      to: new Date(Date.parse(`${range.from}T00:00:00Z`) - DAY).toISOString().slice(0, 10),
    };
    const [po, pi, pr] = await Promise.all([
      loadOrders(db, prev, filters),
      loadItems(db, prev, filters),
      loadRefunds(db, prev, filters),
    ]);
    out.previous = { from: prev.from, to: prev.to, kpis: kpis(po, pi, pr) };
  }
  return out;
}

export async function products(db, range, filters) {
  const [orders, items] = await Promise.all([
    loadOrders(db, range, filters),
    loadItems(db, range, filters),
  ]);
  const live = new Set(orders.map((order) => order.id));
  const map = new Map();
  for (const item of items) {
    if (!live.has(item.order_id)) continue;
    if (filters.category && item.category_id !== filters.category) continue;
    if (
      filters.search &&
      !`${item.name} ${optText(item, null, { sizeFirst: true })}`
        .toLowerCase()
        .includes(filters.search)
    )
      continue;
    const key = filters.by === 'variant' ? item.variant_id : item.product_id;
    const row = map.get(key) || {
      id: key,
      product_id: item.product_id,
      name: item.name,
      option: filters.by === 'variant' ? optText(item, null, { sizeFirst: true }) : '',
      category: item.category_name || 'No category',
      units: 0,
      orders: new Set(),
      revenue: 0,
      cost: 0,
      profit: 0,
      unknown_units: 0,
      discounted_units: 0,
    };
    row.units += item.qty;
    row.orders.add(item.order_id);
    row.revenue += item.price * item.qty;
    if (item.cost === null) row.unknown_units += item.qty;
    else {
      row.cost += item.cost * item.qty;
      row.profit += (item.price - item.cost) * item.qty;
    }
    if (item.original > item.price) row.discounted_units += item.qty;
    map.set(key, row);
  }
  let rows = [...map.values()].map((item) => ({
    ...item,
    orders: item.orders.size,
    average_price: item.units ? Math.round(item.revenue / item.units) : 0,
    profit: item.unknown_units === item.units ? null : item.profit,
  }));
  const key =
    { revenue: 'revenue', units: 'units', profit: 'profit', orders: 'orders' }[filters.sort] ||
    'revenue';
  rows.sort(
    (left, right) =>
      (right[key] ?? -Infinity) - (left[key] ?? -Infinity) || left.name.localeCompare(right.name),
  );
  const totals = {
    products: rows.length,
    units: sum(rows, (row) => row.units),
    revenue: sum(rows, (row) => row.revenue),
    profit: sum(rows, (row) => row.profit || 0),
    unknown_units: sum(rows, (row) => row.unknown_units),
  };
  const total = rows.length;
  rows = rows.slice(0, filters.limit);
  return { rows, total, totals };
}

export async function categories(db, range, filters) {
  const [orders, items] = await Promise.all([
    loadOrders(db, range, filters),
    loadItems(db, range, filters),
  ]);
  const live = new Set(orders.map((order) => order.id));
  const map = new Map();
  for (const item of items) {
    if (!live.has(item.order_id)) continue;
    const key = item.category_id || 'none';
    if (filters.category && key !== filters.category) continue;
    const row = map.get(key) || {
      id: key,
      name: item.category_name || 'No category',
      units: 0,
      orders: new Set(),
      revenue: 0,
      profit: 0,
      unknown_units: 0,
    };
    row.units += item.qty;
    row.orders.add(item.order_id);
    row.revenue += item.price * item.qty;
    if (item.cost === null) row.unknown_units += item.qty;
    else row.profit += (item.price - item.cost) * item.qty;
    map.set(key, row);
  }
  const rows = [...map.values()]
    .map((item) => ({ ...item, orders: item.orders.size }))
    .sort((left, right) => right.revenue - left.revenue);
  const all = sum(rows, (row) => row.revenue);
  return {
    rows: rows.map((row) => ({ ...row, share: pct(row.revenue, all) })),
    totals: { revenue: all, units: sum(rows, (row) => row.units) },
  };
}

export async function payments(db, range, filters) {
  const orders = await loadOrders(db, range, filters);
  const group = (keyOf, labelOf) => {
    const lookup = new Map();
    for (const order of orders) {
      const key = keyOf(order);
      const item = lookup.get(key) || { key, label: labelOf(key), orders: 0, sales: 0 };
      item.orders += 1;
      item.sales += order.total;
      lookup.set(key, item);
    }
    const all = sum(orders, (order) => order.total);
    return [...lookup.values()]
      .sort((left, right) => right.sales - left.sales)
      .map((item) => ({
        ...item,
        share: pct(item.sales, all),
        average: item.orders ? Math.round(item.sales / item.orders) : 0,
      }));
  };
  const LABEL = {
    cod: 'Cash on delivery',
    bank_transfer: 'Bank transfer',
    jazzcash: 'Paid online (JazzCash)',
    cash: 'Cash',
    card: 'Card',
    wallet: 'Wallet',
    split: 'Split payment',
  };
  const where = orderWhere(range, filters);
  const tenders =
    filters.channel === 'online'
      ? []
      : await db.all(
          `SELECT pp.method, SUM(pp.amount) AS amount FROM pos_payments pp JOIN orders o ON o.id = pp.order_id LEFT JOIN order_fulfilment f ON f.order_id = o.id WHERE ${where.sql} GROUP BY pp.method`,
          where.params,
        );
  return {
    methods: group(
      (object) => object.payment_method,
      (key) => LABEL[key] || key,
    ),
    channels: group(
      (object) => (object.counter ? 'counter' : 'online'),
      (key) => (key === 'counter' ? 'Counter (till)' : 'Online'),
    ),
    counter_tenders: tenders
      .map((tender) => ({
        method: tender.method,
        label: LABEL[tender.method] || tender.method,
        amount: int(tender.amount),
      }))
      .sort((left, right) => right.amount - left.amount),
    totals: { orders: orders.length, sales: sum(orders, (order) => order.total) },
  };
}
