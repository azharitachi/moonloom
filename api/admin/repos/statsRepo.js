// days: 0 = all time. Revenue, orders and profit follow the period; the rest are "right now" numbers.
export async function dashboard(db, { days = 0 } = {}) {
  const since = days > 0 ? new Date(Date.now() - days * 864e5).toISOString() : '';
  const when = since ? ' AND created_at >= ?' : '';
  const sp = since ? [since] : [];
  const int = (sql) => `CAST((${sql}) AS INTEGER)`;
  // Every single-number figure in one round trip; the two lists run beside it.
  const [totals, recent, lines] = await Promise.all([
    db.first(
      `SELECT
        ${int(`SELECT COUNT(*) FROM orders WHERE 1=1${when}`)} AS orders,
        ${int("SELECT COUNT(*) FROM orders WHERE status = 'pending'")} AS pending,
        ${int('SELECT COUNT(*) FROM products')} AS products,
        ${int("SELECT COUNT(*) FROM users WHERE role = 'customer'")} AS customers,
        ${int('SELECT COUNT(*) FROM categories')} AS categories,
        ${int('SELECT COUNT(*) FROM branches')} AS branches,
        ${int('SELECT COUNT(*) FROM warehouses')} AS warehouses,
        ${int('SELECT COUNT(*) FROM pos_cashiers')} AS cashiers,
        ${int('SELECT COUNT(*) FROM team_members')} AS team,
        ${int('SELECT COUNT(*) FROM product_variants WHERE stock <= 3')} AS low_stock,
        ${int(`SELECT COALESCE(SUM(total), 0) FROM orders WHERE status NOT IN ('cancelled', 'returned')${when}`)} AS revenue,
        ${int('SELECT COUNT(*) FROM products p WHERE p.cost_price IS NULL AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.cost_price IS NULL)')} AS no_cost`,
      [...sp, ...sp],
    ),
    db.all(
      'SELECT id, order_number, customer_name, total, status, created_at FROM orders ORDER BY created_at DESC LIMIT 5',
    ),
    // one row per order: what was charged for items, what they cost, and whether every item had a purchase price
    db.all(
      `SELECT o.id, o.discount, o.tax, o.tax_included,
        CAST(SUM(oi.price * oi.qty) AS INTEGER) AS items_total,
        CAST(SUM(COALESCE(oi.cost_price, 0) * oi.qty) AS INTEGER) AS items_cost,
        CAST(SUM(CASE WHEN oi.cost_price IS NULL THEN 1 ELSE 0 END) AS INTEGER) AS unknown,
        CAST(SUM((COALESCE(oi.original_price, oi.price) - oi.price) * oi.qty) AS INTEGER) AS item_savings
      FROM orders o JOIN order_items oi ON oi.order_id = o.id
      WHERE o.status NOT IN ('cancelled', 'returned')${when.replace('created_at', 'o.created_at')} GROUP BY o.id, o.discount, o.tax, o.tax_included`,
      sp,
    ),
  ]);
  const { orders, pending, products, customers, revenue } = totals;
  const lowStock = totals.low_stock;
  // Profit = money from items − what they cost − discounts taken off the order.
  // Orders where any item has no purchase price are left out (we would be guessing) and counted instead.
  let profit = 0;
  let profitRevenue = 0;
  let counted = 0;
  let missing = 0;
  let given = 0;
  let taxTotal = 0;
  for (const line of lines) {
    given += line.discount + line.item_savings;
    taxTotal += Number(line.tax) || 0;
    if (line.unknown > 0) {
      missing += 1;
      continue;
    }
    counted += 1;
    // tax already inside the prices belongs to the tax authority, not to the shop
    const inside = Number(line.tax_included) ? Number(line.tax) || 0 : 0;
    profit += line.items_total - line.items_cost - line.discount - inside;
    profitRevenue += line.items_total - line.discount - inside;
  }
  const noCost = totals.no_cost;
  return {
    orders,
    pending,
    products,
    customers,
    lowStock,
    revenue,
    recent,
    days,
    profit: {
      amount: profit,
      margin: profitRevenue > 0 ? Math.round((profit / profitRevenue) * 1000) / 10 : null,
      orders: counted,
      ordersMissingCost: missing,
      productsMissingCost: noCost,
    },
    discountsGiven: given,
    taxCollected: taxTotal,
    // what the Setup guide on the home page ticks off
    setup: {
      products,
      categories: totals.categories,
      branches: totals.branches,
      warehouses: totals.warehouses,
      cashiers: totals.cashiers,
      team: totals.team,
    },
  };
}
