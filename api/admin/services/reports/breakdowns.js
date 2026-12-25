// Reports that split sales by branch, cashier, customer, discount, return and location, plus the stock report.
import { optionText as optText } from '../../../shared/lib/options.js';
import { int, pct, sum } from './math.js';
import { loadItems, loadOrders, loadRefunds, orderMoney } from './data.js';
import { customerKey } from './measures.js';

export async function branches(db, range, filters) {
  const [orders, items, refunds] = await Promise.all([
    loadOrders(db, range, filters),
    loadItems(db, range, filters),
    loadRefunds(db, range, filters),
  ]);
  const money = orderMoney(items);
  const map = new Map();
  for (const order of orders) {
    const key = order.branch_id || 'none';
    const item = map.get(key) || {
      id: key,
      name: order.branch_name || 'No branch',
      orders: 0,
      delivery: 0,
      pickup: 0,
      counter: 0,
      units: 0,
      sales: 0,
      refunds: 0,
      net: 0,
    };
    item.orders += 1;
    item.sales += order.total;
    item.units += money.get(order.id)?.units || 0;
    if (order.method === 'walkin') item.counter += 1;
    else if (order.method === 'pickup') item.pickup += 1;
    else item.delivery += 1;
    map.set(key, item);
  }
  for (const refund of refunds) {
    const key = refund.branch_id || 'none';
    const value = map.get(key);
    if (value) value.refunds += refund.amount;
  }
  const rows = [...map.values()]
    .map((item) => ({
      ...item,
      net: item.sales - item.refunds,
      average: item.orders ? Math.round(item.sales / item.orders) : 0,
    }))
    .sort((left, right) => right.sales - left.sales);
  return {
    rows,
    totals: {
      orders: orders.length,
      sales: sum(rows, (row) => row.sales),
      refunds: sum(rows, (row) => row.refunds),
    },
  };
}

export async function cashiers(db, range, filters) {
  const [orders, refunds] = await Promise.all([
    loadOrders(db, range, { ...filters, channel: 'counter' }),
    loadRefunds(db, range, { ...filters, channel: 'counter' }),
  ]);
  const map = new Map();
  for (const order of orders) {
    const key = order.cashier_id || 'none';
    const item = map.get(key) || {
      id: key,
      name: order.cashier_name || 'Unknown',
      branch: order.branch_name || '',
      sales_count: 0,
      sales: 0,
      discounts: 0,
      refunds: 0,
      refunds_count: 0,
    };
    item.sales_count += 1;
    item.sales += order.total;
    item.discounts += order.discount;
    map.set(key, item);
  }
  for (const refund of refunds) {
    const key = refund.cashier_id || 'none';
    const row = map.get(key) || {
      id: key,
      name: refund.by || 'Unknown',
      branch: '',
      sales_count: 0,
      sales: 0,
      discounts: 0,
      refunds: 0,
      refunds_count: 0,
    };
    row.refunds += refund.amount;
    row.refunds_count += 1;
    map.set(key, row);
  }
  const rows = [...map.values()]
    .map((item) => ({
      ...item,
      net: item.sales - item.refunds,
      average: item.sales_count ? Math.round(item.sales / item.sales_count) : 0,
    }))
    .sort((left, right) => right.sales - left.sales);
  return {
    rows,
    totals: {
      sales_count: sum(rows, (row) => row.sales_count),
      sales: sum(rows, (row) => row.sales),
      refunds: sum(rows, (row) => row.refunds),
    },
  };
}

export async function customers(db, range, filters) {
  const orders = await loadOrders(db, range, filters);
  const map = new Map();
  for (const order of orders) {
    if (order.counter && !order.user_id && (!order.phone || order.phone === '-')) continue; // an anonymous counter sale is nobody in particular
    const key = customerKey(order);
    const item = map.get(key) || {
      id: key,
      name: order.customer_name,
      phone: order.phone,
      account: !!order.user_id,
      orders: 0,
      spent: 0,
      first: order.created_at,
      last: order.created_at,
      counter_orders: 0,
    };
    item.orders += 1;
    item.spent += order.total;
    item.last = order.created_at > item.last ? order.created_at : item.last;
    item.first = order.created_at < item.first ? order.created_at : item.first;
    if (order.counter) item.counter_orders += 1;
    if (order.created_at >= item.last) item.name = order.customer_name;
    map.set(key, item);
  }
  let rows = [...map.values()].map((item) => ({
    ...item,
    average: item.orders ? Math.round(item.spent / item.orders) : 0,
  }));
  if (filters.search)
    rows = rows.filter((row) => `${row.name} ${row.phone}`.toLowerCase().includes(filters.search));
  if (filters.repeat) rows = rows.filter((row) => row.orders > 1);
  rows.sort(
    (left, right) =>
      (filters.sort === 'orders'
        ? right.orders - left.orders
        : filters.sort === 'last'
          ? right.last.localeCompare(left.last)
          : right.spent - left.spent) || left.name.localeCompare(right.name),
  );
  const total = rows.length;
  return {
    rows: rows.slice(0, filters.limit),
    total,
    totals: {
      customers: total,
      repeat: rows.filter((row) => row.orders > 1).length,
      spent: sum(rows, (row) => row.spent),
      orders: sum(rows, (row) => row.orders),
    },
  };
}

export async function discounts(db, range, filters) {
  const [orders, items] = await Promise.all([
    loadOrders(db, range, filters),
    loadItems(db, range, filters),
  ]);
  const coupons = new Map();
  const promos = new Map();
  for (const order of orders) {
    if (order.coupon_code) {
      const item = coupons.get(order.coupon_code) || {
        code: order.coupon_code,
        orders: 0,
        sales: 0,
        discount: 0,
      };
      item.orders += 1;
      item.sales += order.total;
      item.discount += order.discount;
      coupons.set(order.coupon_code, item);
    }
    let notes = [];
    try {
      notes = JSON.parse(order.discount_note || '[]');
    } catch {
      notes = [];
    }
    for (const item of Array.isArray(notes) ? notes : []) {
      if (!item || typeof item.name !== 'string') continue;
      const params = promos.get(item.name) || { name: item.name, orders: 0, discount: 0 };
      params.orders += 1;
      params.discount += int(item.amount);
      promos.set(item.name, params);
    }
  }
  const live = new Set(orders.map((order) => order.id));
  const cuts = sum(
    items.filter((item) => live.has(item.order_id)),
    (item) => (item.original - item.price) * item.qty,
  );
  const discounted = orders.filter((order) => order.discount > 0).length;
  return {
    coupons: [...coupons.values()].sort((left, right) => right.discount - left.discount),
    promotions: [...promos.values()].sort((left, right) => right.discount - left.discount),
    totals: {
      order_discounts: sum(orders, (order) => order.discount),
      price_cuts: cuts,
      orders_with_discount: discounted,
      orders: orders.length,
      share_of_orders: pct(discounted, orders.length),
    },
  };
}

export async function returns(db, range, filters) {
  const refunds = await loadRefunds(db, range, filters);
  const where = ['rt.created_at >= ?', 'rt.created_at < ?'];
  const params = [range.a, range.b];
  if (filters.returnStatus) {
    where.push('rt.status = ?');
    params.push(filters.returnStatus);
  }
  if (filters.channel === 'counter') where.push('1 = 0'); // returns are asked for online; the till has refunds
  if (filters.branch) {
    if (filters.branch === 'none') where.push('fl.branch_id IS NULL');
    else {
      where.push('fl.branch_id = ?');
      params.push(filters.branch);
    }
  }
  const reqs =
    filters.channel === 'counter'
      ? []
      : await db.all(
          `SELECT rt.id, rt.status, rt.reason, rt.refund, rt.created_at, o.order_number, o.customer_name FROM order_returns rt JOIN orders o ON o.id = rt.order_id LEFT JOIN order_fulfilment fl ON fl.order_id = o.id WHERE ${where.join(' AND ')} ORDER BY rt.created_at DESC`,
          params,
        );
  const reasons = new Map();
  for (const req of reqs) {
    const key = req.reason || 'No reason given';
    reasons.set(key, (reasons.get(key) || 0) + 1);
  }
  const sales = await loadOrders(db, range, { ...filters, status: '' });
  const sold = sum(sales, (sale) => sale.total);
  return {
    requests: reqs.map((req) => ({ ...req, refund: int(req.refund) })),
    refunds: refunds.sort((left, right) => right.at.localeCompare(left.at)),
    reasons: [...reasons.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((left, right) => right.count - left.count),
    totals: {
      requests: reqs.length,
      refunded: sum(refunds, (refund) => refund.amount),
      refunds_count: refunds.length,
      counter_refunds: sum(
        refunds.filter((refund) => refund.kind === 'counter'),
        (refund) => refund.amount,
      ),
      online_refunds: sum(
        refunds.filter((refund) => refund.kind === 'online'),
        (refund) => refund.amount,
      ),
      refund_rate: pct(
        sum(refunds, (refund) => refund.amount),
        sold,
      ),
    },
  };
}

export async function locations(db, range, filters) {
  const orders = await loadOrders(db, range, {
    ...filters,
    channel: filters.channel === 'counter' ? 'counter' : 'online',
  });
  const map = new Map();
  for (const order of orders) {
    const city = String(order.city || '').trim() || 'Unknown';
    const lowerCase = city.toLowerCase();
    const item = map.get(lowerCase) || { name: city, orders: 0, sales: 0 };
    item.orders += 1;
    item.sales += order.total;
    map.set(lowerCase, item);
  }
  const all = sum(orders, (order) => order.total);
  const rows = [...map.values()]
    .sort((left, right) => right.sales - left.sales)
    .map((item) => ({
      ...item,
      share: pct(item.sales, all),
      average: Math.round(item.sales / item.orders),
    }));
  return {
    rows: rows.slice(0, filters.limit),
    total: rows.length,
    totals: { cities: rows.length, orders: orders.length, sales: all },
  };
}

// Stock is "right now", not a period: what is on the shelf, what it cost and what it would sell for.
export async function stock(db, _r, filters) {
  const branchMode = !!filters.branch && filters.branch !== 'none';
  const sql = branchMode
    ? `SELECT v.id, v.size, v.color, v.extra, v.sku, COALESCE(bs.stock, 0) AS stock, v.price AS vprice, v.cost_price AS vcost, p.id AS product_id, p.name, p.price, p.cost_price, p.is_active, c.id AS category_id, c.name AS category_name FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN categories c ON c.id = p.category_id LEFT JOIN branch_stock bs ON bs.variant_id = v.id AND bs.branch_id = ?`
    : 'SELECT v.id, v.size, v.color, v.extra, v.sku, v.stock, v.price AS vprice, v.cost_price AS vcost, p.id AS product_id, p.name, p.price, p.cost_price, p.is_active, c.id AS category_id, c.name AS category_name FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN categories c ON c.id = p.category_id';
  const rows0 = await db.all(sql, branchMode ? [filters.branch] : []);
  let rows = rows0.map((item) => {
    const price = int(item.vprice ?? item.price);
    const cost = item.vcost ?? item.cost_price;
    const stockN = Math.max(0, int(item.stock));
    return {
      id: item.id,
      product_id: item.product_id,
      name: item.name,
      option: optText(item, null, { sizeFirst: true }),
      sku: item.sku || '',
      category: item.category_name || 'No category',
      category_id: item.category_id,
      active: !!Number(item.is_active),
      stock: stockN,
      price,
      cost: cost == null ? null : int(cost),
      cost_value: cost == null ? null : int(cost) * stockN,
      retail_value: price * stockN,
    };
  });
  if (filters.category) rows = rows.filter((row) => row.category_id === filters.category);
  if (filters.search)
    rows = rows.filter((row) =>
      `${row.name} ${row.option} ${row.sku}`.toLowerCase().includes(filters.search),
    );
  const summaryRows = rows;
  if (filters.stock === 'out') rows = rows.filter((row) => row.stock === 0);
  else if (filters.stock === 'low')
    rows = rows.filter((row) => row.stock > 0 && row.stock <= filters.threshold);
  else if (filters.stock === 'in') rows = rows.filter((row) => row.stock > 0);
  rows.sort((left, right) => left.stock - right.stock || left.name.localeCompare(right.name));
  const totals = {
    variants: summaryRows.length,
    units: sum(summaryRows, (summaryRow) => summaryRow.stock),
    cost_value: sum(summaryRows, (summaryRow) => summaryRow.cost_value || 0),
    retail_value: sum(summaryRows, (summaryRow) => summaryRow.retail_value),
    out: summaryRows.filter((summaryRow) => summaryRow.stock === 0).length,
    low: summaryRows.filter(
      (summaryRow) => summaryRow.stock > 0 && summaryRow.stock <= filters.threshold,
    ).length,
    missing_cost: summaryRows.filter(
      (summaryRow) => summaryRow.cost === null && summaryRow.stock > 0,
    ).length,
    threshold: filters.threshold,
  };
  return { rows: rows.slice(0, filters.limit), total: rows.length, totals };
}
