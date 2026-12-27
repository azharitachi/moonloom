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
  appointment_confirmed: {
    label: 'Appointment booked',
    when: 'Right after an appointment is booked.',
    body: 'Hi {{1}}, your appointment at {{2}} is booked: {{3}} on {{4}} at {{5}}. Booking number {{6}}.',
    gaps: [
      'Customer first name',
      'Store name',
      'Service',
      'Date, for example Saturday 12 December',
      'Time, for example 3:30 pm',
      'Booking number',
    ],
    setting: 'appointment_confirmed',
  },
  appointment_reminder: {
    label: 'Appointment reminder',
    when: 'Before the appointment, when you turn reminders on.',
    body: 'Hi {{1}}, a reminder of your appointment at {{2}}: {{3}} on {{4}} at {{5}}. Please let us know if you cannot make it.',
    gaps: [
      'Customer first name',
      'Store name',
      'Service',
      'Date, for example Saturday 12 December',
      'Time, for example 3:30 pm',
    ],
    setting: 'appointment_reminder',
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
  {
    key: 'appointment_confirmed',
    label: 'Appointment booked',
    hint: 'Sent when an appointment is booked (appointment stores).',
  },
  {
    key: 'appointment_reminder',
    label: 'Appointment reminder',
    hint: 'Sent before an appointment, when reminders are on (appointment stores).',
  },
];

// WhatsApp refuses new lines, tabs and long gaps inside a filled-in value.
export const clean = (value, max = 200) =>
  String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max) || '-';

// The values for a template's numbered gaps, in order.
export function paramsFor(name, order, { storeName, money, appointment = null }) {
  const first = String(order.customer_name || 'there')
    .trim()
    .split(/\s+/)[0];
  if (name === 'appointment_confirmed' || name === 'appointment_reminder') {
    const parts = [
      first,
      storeName,
      appointment?.service,
      appointment?.dayText,
      appointment?.timeText,
    ];
    return (name === 'appointment_confirmed' ? [...parts, order.order_number] : parts).map((item) =>
      clean(item),
    );
  }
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
