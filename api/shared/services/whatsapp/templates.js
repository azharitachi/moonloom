// The WhatsApp message templates. WhatsApp only lets a business send a message it has approved in advance, so the service provider
// creates these in Meta (names and wording below) and the shop fills the numbered gaps. Keep the wording in step with what was approved.
export const TEMPLATES = {
  order_confirmed: {
    label: 'Order confirmed',
    when: 'Right after the order is placed (online orders: once the payment is confirmed).',
    body: 'Hi {{1}}, thank you for your order {{2}} from {{3}}. Total {{4}}. Tap Confirm order below to confirm it, and we will message you when it is on its way.',
    button: 'Confirm order', // a quick-reply button: when the shopper taps it, the order is confirmed in the shop
    gaps: ['Shopper first name', 'Order number', 'Store name', 'Total'],
    setting: 'order_confirmed',
  },
  order_shipped: {
    label: 'Order shipped',
    when: 'When the order is marked as shipped.',
    body: 'Hi {{1}}, your order {{2}} from {{3}} is on its way. {{4}}',
    gaps: [
      'Shopper first name',
      'Order number',
      'Store name',
      'Courier and tracking number, or a short note',
    ],
    setting: 'order_shipped',
  },
  order_ready: {
    label: 'Ready for pickup',
    when: 'When a pickup order is ready to collect.',
    body: 'Hi {{1}}, your order {{2}} from {{3}} is ready for pickup. Please bring your order number.',
    gaps: ['Shopper first name', 'Order number', 'Store name'],
    setting: 'order_shipped',
  },
  order_delivered: {
    label: 'Order delivered',
    when: 'When the order is marked as delivered.',
    body: 'Hi {{1}}, your order {{2}} from {{3}} was delivered. Thank you for shopping with us.',
    gaps: ['Shopper first name', 'Order number', 'Store name'],
    setting: 'order_delivered',
  },
};

// What a store can switch on or off (order_ready follows order_shipped).
export const EVENTS = [
  {
    key: 'order_confirmed',
    label: 'Order confirmed',
    hint: 'Sent as soon as the order is placed or paid.',
  },
  {
    key: 'order_shipped',
    label: 'Shipped or ready for pickup',
    hint: 'Sent when you mark the order shipped.',
  },
  { key: 'order_delivered', label: 'Delivered', hint: 'Sent when you mark the order delivered.' },
];

// WhatsApp refuses new lines, tabs and long gaps inside a filled-in value.
export const clean = (value, max = 200) =>
  String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max) || '-';

// The values for a template's numbered gaps, in order.
export function paramsFor(name, order, { storeName, money }) {
  const first = String(order.customer_name || 'there')
    .trim()
    .split(/\s+/)[0];
  const base = [first, order.order_number, storeName];
  if (name === 'order_confirmed') return [...base, money(order.total)].map((item) => clean(item));
  if (name === 'order_shipped') {
    const track = order.tracking;
    const note = track?.tracking_number
      ? `Courier: ${track.carrier || 'our courier'}, tracking number ${track.tracking_number}.`
      : 'We will share tracking details soon.';
    return [...base, note].map((item) => clean(item));
  }
  return base.map((item) => clean(item));
}
