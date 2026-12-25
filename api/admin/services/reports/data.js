// Reads orders, order lines and refunds for a period from the database, and works out what each order is worth.
import { int, pct } from './math.js';

// ---- reading the orders ------------------------------------------------------------------------------------------------------------
// One WHERE clause for orders (o), their fulfilment (f). Used by the order query and the item query so they always agree.
export function orderWhere(range, filters, { ignoreStatus = false } = {}) {
  const where = ['o.created_at >= ?', 'o.created_at < ?'];
  const params = [range.a, range.b];
  if (!ignoreStatus) {
    if (filters.status === '') where.push("o.status NOT IN ('cancelled', 'returned')");
    else if (filters.status !== 'all') {
      where.push('o.status = ?');
      params.push(filters.status);
    }
  }
  if (filters.channel === 'counter') where.push("f.method = 'walkin'");
  else if (filters.channel === 'online') where.push("(f.method IS NULL OR f.method <> 'walkin')");
  if (filters.branch) {
    if (filters.branch === 'none') where.push('f.branch_id IS NULL');
    else {
      where.push('f.branch_id = ?');
      params.push(filters.branch);
    }
  }
  if (filters.payment) {
    where.push('o.payment_method = ?');
    params.push(filters.payment);
  }
  return { sql: where.join(' AND '), params };
}

const FROM_ORDERS = 'FROM orders o LEFT JOIN order_fulfilment f ON f.order_id = o.id';

export async function loadOrders(db, range, filters, opts) {
  const where = orderWhere(range, filters, opts);
  const rows = await db.all(
    `SELECT o.id, o.order_number, o.user_id, o.customer_name, o.phone, o.city, o.payment_method, o.subtotal, o.shipping, o.total, o.discount, o.tax, o.tax_included, o.coupon_code, o.discount_note, o.status, o.created_at,
            f.method AS method, f.branch_id, f.branch_name, ps.cashier_id, ps.cashier_name
     ${FROM_ORDERS} LEFT JOIN pos_sales ps ON ps.order_id = o.id WHERE ${where.sql} ORDER BY o.created_at`,
    where.params,
  );
  return rows.map((row) => ({
    ...row,
    subtotal: int(row.subtotal),
    shipping: int(row.shipping),
    total: int(row.total),
    discount: int(row.discount),
    tax: int(row.tax),
    tax_included: Number(row.tax_included ?? 1) !== 0,
    counter: row.method === 'walkin',
  }));
}

export async function loadItems(db, range, filters, opts) {
  const where = orderWhere(range, filters, opts);
  const rows = await db.all(
    `SELECT oi.order_id, oi.product_id, oi.variant_id, oi.name, oi.size, oi.color, oi.extra, oi.price, oi.original_price, oi.cost_price, oi.qty, p.category_id, c.name AS category_name
     ${FROM_ORDERS} JOIN order_items oi ON oi.order_id = o.id LEFT JOIN products p ON p.id = oi.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE ${where.sql}`,
    where.params,
  );
  return rows.map((row) => ({
    ...row,
    price: int(row.price),
    qty: int(row.qty),
    original: row.original_price == null ? int(row.price) : int(row.original_price),
    cost: row.cost_price == null ? null : int(row.cost_price),
  }));
}

// Per order: item money, cost, and whether every item has a purchase price.
export function orderMoney(items) {
  const by = new Map();
  for (const item of items) {
    const match = by.get(item.order_id) || {
      items_total: 0,
      cost: 0,
      unknown: 0,
      units: 0,
      cuts: 0,
    };
    match.items_total += item.price * item.qty;
    match.cost += (item.cost ?? 0) * item.qty;
    match.units += item.qty;
    match.cuts += (item.original - item.price) * item.qty;
    if (item.cost === null) match.unknown += 1;
    by.set(item.order_id, match);
  }
  return by;
}

export function profitOf(orders, money) {
  let profit = 0;
  let base = 0;
  let counted = 0;
  let missing = 0;
  for (const order of orders) {
    const match = money.get(order.id);
    if (!match) continue;
    if (match.unknown > 0) {
      missing += 1;
      continue;
    }
    counted += 1;
    const inside = order.tax_included ? order.tax || 0 : 0; // tax already inside the prices is not the shop's money
    profit += match.items_total - match.cost - order.discount - inside;
    base += match.items_total - order.discount - inside;
  }
  return { amount: profit, margin: pct(profit, base), orders: counted, ordersMissingCost: missing };
}

// Money paid back in the period. Counter refunds and received returns, on the day they were paid; not for cancelled or returned orders (those are not in sales).
export async function loadRefunds(db, range, filters) {
  const out = [];
  const skipOnline = filters.channel === 'counter';
  const skipCounter = filters.channel === 'online';
  if (!skipCounter) {
    const where = [
      'pr.created_at >= ?',
      'pr.created_at < ?',
      "o.status NOT IN ('cancelled', 'returned')",
    ];
    const params = [range.a, range.b];
    if (filters.branch) {
      if (filters.branch === 'none') where.push('pr.branch_id IS NULL');
      else {
        where.push('pr.branch_id = ?');
        params.push(filters.branch);
      }
    }
    if (filters.payment) {
      where.push('o.payment_method = ?');
      params.push(filters.payment);
    }
    const rows = await db.all(
      `SELECT pr.id, pr.amount, pr.method, pr.reason, pr.cashier_name, pr.cashier_id, pr.created_at, pr.branch_id, o.order_number, o.id AS order_id FROM pos_refunds pr JOIN orders o ON o.id = pr.order_id WHERE ${where.join(' AND ')} ORDER BY pr.created_at`,
      params,
    );
    for (const row of rows)
      out.push({
        id: row.id,
        kind: 'counter',
        order_id: row.order_id,
        order_number: row.order_number,
        amount: int(row.amount),
        method: row.method,
        reason: row.reason || '',
        by: row.cashier_name,
        cashier_id: row.cashier_id,
        at: row.created_at,
        status: 'refunded',
        branch_id: row.branch_id,
      });
  }
  if (!skipOnline) {
    const where = [
      "rt.status = 'received'",
      'rt.refund > 0',
      'rt.updated_at >= ?',
      'rt.updated_at < ?',
      "o.status NOT IN ('cancelled', 'returned')",
      "(fl.method IS NULL OR fl.method <> 'walkin')",
    ];
    const params = [range.a, range.b];
    if (filters.branch) {
      if (filters.branch === 'none') where.push('fl.branch_id IS NULL');
      else {
        where.push('fl.branch_id = ?');
        params.push(filters.branch);
      }
    }
    if (filters.payment) {
      where.push('o.payment_method = ?');
      params.push(filters.payment);
    }
    const rows = await db.all(
      `SELECT rt.id, rt.refund, rt.reason, rt.updated_at, o.order_number, o.id AS order_id, fl.branch_id FROM order_returns rt JOIN orders o ON o.id = rt.order_id LEFT JOIN order_fulfilment fl ON fl.order_id = o.id WHERE ${where.join(' AND ')} ORDER BY rt.updated_at`,
      params,
    );
    for (const row of rows)
      out.push({
        id: row.id,
        kind: 'online',
        order_id: row.order_id,
        order_number: row.order_number,
        amount: int(row.refund),
        method: '',
        reason: row.reason || '',
        by: '',
        at: row.updated_at,
        status: 'received',
        branch_id: row.branch_id,
      });
  }
  return out;
}
