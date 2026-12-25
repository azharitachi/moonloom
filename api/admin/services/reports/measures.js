// Totals used by several reports: the trend over time and the headline numbers.
import { DAY, sum } from './math.js';
import { orderMoney, profitOf } from './data.js';

// ---- buckets for the trend ----------------------------------------------------------------------------------------------------------
export function bucketKey(day, group) {
  if (group === 'month') return day.slice(0, 7);
  if (group === 'week') {
    const date = new Date(`${day}T00:00:00Z`);
    const back = (date.getUTCDay() + 6) % 7;
    return new Date(date.getTime() - back * DAY).toISOString().slice(0, 10);
  }
  return day;
}

export function trend(range, filters, orders, refunds) {
  const map = new Map();
  const put = (key) => {
    if (!map.has(key)) map.set(key, { key, orders: 0, sales: 0, refunds: 0, net: 0 });
    return map.get(key);
  };
  // every bucket in the range is there, even with no sales, so the chart has no holes
  for (
    let counter = Date.parse(`${range.from}T00:00:00Z`);
    counter <= Date.parse(`${range.to}T00:00:00Z`);
    counter += DAY
  )
    put(bucketKey(new Date(counter).toISOString().slice(0, 10), filters.group));
  for (const order of orders) {
    const currentPut = put(bucketKey(range.dayOf(order.created_at), filters.group));
    currentPut.orders += 1;
    currentPut.sales += order.total;
  }
  for (const refund of refunds) {
    const currentPut = put(bucketKey(range.dayOf(refund.at), filters.group));
    currentPut.refunds += refund.amount;
  }
  return [...map.values()]
    .sort((left, right) => left.key.localeCompare(right.key))
    .map((item) => ({ ...item, net: item.sales - item.refunds }));
}

export const customerKey = (object) =>
  object.user_id
    ? `u:${object.user_id}`
    : `p:${
        String(object.phone || '')
          .replace(/\D/g, '')
          .slice(-9) || object.id
      }`;

export function kpis(orders, items, refunds) {
  const money = orderMoney(items);
  const sales = sum(orders, (order) => order.total);
  const refunded = sum(refunds, (refund) => refund.amount);
  const profit = profitOf(orders, money);
  const buyers = new Set(orders.map(customerKey));
  return {
    orders: orders.length,
    units: sum(orders, (order) => money.get(order.id)?.units || 0),
    items: sum(orders, (order) => money.get(order.id)?.items_total || 0),
    discounts: sum(orders, (order) => order.discount),
    shipping: sum(orders, (order) => order.shipping),
    tax: sum(orders, (order) => order.tax),
    sales,
    refunds: refunded,
    net: sales - refunded,
    average_order: orders.length ? Math.round(sales / orders.length) : 0,
    customers: buyers.size,
    profit,
  };
}
