// What the three couriers have in common: names, setup fields, and one set of parcel states that every courier's own words map to.
export const COURIERS = {
  postex: {
    id: 'postex',
    name: 'PostEx',
    modes: ['mock', 'live'],
    blurb: 'Cash on delivery and prepaid parcels across Pakistan.',
    fields: [
      {
        key: 'token',
        label: 'API token',
        secret: true,
        help: 'PostEx merchant dashboard, under API.',
      },
    ],
    settings: [
      {
        key: 'pickup_code',
        label: 'Pickup address code',
        help: 'The code of your pickup address in PostEx.',
      },
    ],
  },
  tcs: {
    id: 'tcs',
    name: 'TCS',
    modes: ['mock', 'test', 'live'],
    blurb: 'TCS COD and Ship4Me bookings.',
    fields: [
      { key: 'username', label: 'Username' },
      { key: 'password', label: 'Password', secret: true },
      { key: 'api_key', label: 'API key', secret: true, help: 'From developer.tcscourier.com.' },
      { key: 'cost_center', label: 'Cost center code', help: 'From TCS Envio, under Setup.' },
    ],
    settings: [
      { key: 'origin_city', label: 'Origin city', help: 'The city parcels are sent from.' },
    ],
  },
  leopards: {
    id: 'leopards',
    name: 'Leopards',
    modes: ['mock', 'test', 'live'],
    blurb: 'Leopards COD parcels.',
    fields: [
      { key: 'api_key', label: 'API key', secret: true, help: 'Leopards dashboard, API Settings.' },
      { key: 'api_password', label: 'API password', secret: true },
    ],
    settings: [
      {
        key: 'origin_city',
        label: 'Origin city',
        help: 'A Leopards city id or name, or "self" for the city of your account.',
      },
      {
        key: 'sender_name',
        label: 'Sender name',
        help: 'Printed on the parcel. Your shop name is used when empty.',
      },
      { key: 'sender_phone', label: 'Sender phone' },
      { key: 'sender_address', label: 'Sender address' },
    ],
  },
};
export const COURIER_IDS = Object.keys(COURIERS);
export const MODES = ['mock', 'test', 'live'];

// our states, in the order a parcel moves through them
export const STATES = [
  'booked',
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'delivery_failed',
  'delivered',
  'returning',
  'returned',
  'cancelled',
];
export const LABEL = {
  booked: 'Booked',
  picked_up: 'Picked up',
  in_transit: 'On the way',
  out_for_delivery: 'Out for delivery',
  delivery_failed: 'Delivery failed',
  delivered: 'Delivered',
  returning: 'Coming back to you',
  returned: 'Returned to you',
  cancelled: 'Cancelled',
};
// no more changes expected
export const FINAL = ['delivered', 'returned', 'cancelled'];

// Courier words -> our states. The first matching line wins, so the specific ones come first.
const WORDS = [
  [/cancel/, 'cancelled'],
  [
    /return.*(deliver|received|shipper|origin|merchant)|returned to|rto (received|delivered)|^returned/,
    'returned',
  ],
  [/return|rto|out for return|refused|reverse/, 'returning'],
  [/out for deliver|with courier|dispatched for delivery|arrival at delivery/, 'out_for_delivery'],
  [
    /undeliver|attempt|not available|address|refus|customer not|reschedul|delivery under review|hold|failed/,
    'delivery_failed',
  ],
  [/deliver/, 'delivered'],
  [/pick(ed)?[ -]?up|received at|collected/, 'picked_up'],
  [/transit|route|warehouse|hub|dispatch|arrived|departed|forward/, 'in_transit'],
  [/book|unbooked|created|pending|ready|new/, 'booked'],
];
export function normalize(raw) {
  const text = String(raw || '')
    .toLowerCase()
    .trim();
  if (!text) return 'booked';
  for (const [re, st] of WORDS) if (re.test(text)) return st;
  return 'in_transit';
}
