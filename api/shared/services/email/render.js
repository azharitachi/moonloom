// Turns an email template and its data into the final subject and HTML.
import { TEMPLATE_META } from './defaults.js';
import {
  bankBlock,
  button,
  orderBlock,
  productBlock,
  returnBlock,
  trackingBlock,
  appointmentBlock,
} from './blocks.js';
import { dayText, timeText } from '../appointments/time.js';
import { esc, fill, paragraphs } from './html.js';
import { wrap } from './layouts.js';
import { paletteFor } from './palette.js';

const PAYMENT = {
  cod: 'Cash on delivery',
  bank_transfer: 'Bank transfer',
  jazzcash: 'Paid online',
};
const STATUS = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function moneyFn(site) {
  const { symbol, position } = site.currency;
  return (number) => {
    const localeString = Number(number || 0).toLocaleString('en-US');
    return position === 'after' ? `${localeString} ${symbol}` : `${symbol} ${localeString}`;
  };
}

// key: template key. data: { user?, order? }. Returns { subject, html, text }.
const PICKUP_TEXT = {
  status_shipped: {
    subject: 'Your order {{order_number}} is ready for pickup',
    heading: 'Ready for pickup',
    body: 'Hi {{name}}, your order {{order_number}} is ready. Please collect it from the branch below and bring your order number.',
    button_text: 'View my order',
  },
  status_delivered: {
    subject: 'Thank you for collecting order {{order_number}}',
    heading: 'Collected. Thank you!',
    body: 'Hi {{name}}, order {{order_number}} was handed over to you. We hope you enjoy it.',
    button_text: 'Keep shopping',
  },
};
export function renderEmail(key, data, config, site, baseUrl = '') {
  const o0 = data.order;
  let tpl = config.templates[key];
  // A pickup order is not "shipped" or "delivered": the customer is told it is ready, and thanked once collected.
  if (o0?.fulfilment?.method === 'pickup' && PICKUP_TEXT[key])
    tpl = { ...tpl, ...PICKUP_TEXT[key] };
  const currentPaletteFor = paletteFor(site, config.design);
  const money = moneyFn(site);
  const { order } = data;
  const { user } = data;
  const tr = ['status_shipped', 'status_delivered', 'tracking_update'].includes(key)
    ? order?.tracking
    : null; // only the shipping emails carry tracking
  const vars = {
    name: (order?.customer_name || user?.name || 'there').split(' ')[0],
    store_name: site.brand.name,
    order_number: order?.order_number,
    status:
      (order?.fulfilment?.method === 'pickup' &&
        { shipped: 'Ready for pickup', delivered: 'Collected' }[order?.status]) ||
      STATUS[order?.status] ||
      '',
    total: order ? money(order.total) : '',
    subtotal: order ? money(order.subtotal) : '',
    shipping: order ? (order.shipping ? money(order.shipping) : 'Free') : '',
    payment_method: PAYMENT[order?.payment_method] || '',
    carrier: order?.tracking?.carrier || '',
    tracking_number: order?.tracking?.tracking_number || '',
    tracking_url: order?.tracking?.tracking_url || '',
    return_reason: data.ret?.reason || '',
    refund: data.ret ? money(data.ret.refund) : '',
    seller_note: data.ret?.seller_note || '',
    product_name: data.product?.name || '',
    product_price: data.product?.price ? money(data.product.price) : '',
    service_name: data.appointment?.service || '',
    provider_name: data.appointment?.provider || '',
    appointment_date: data.appointment ? dayText(data.appointment.day) : '',
    appointment_time: data.appointment ? timeText(data.appointment.start) : '',
    place_note: data.place || '',
    cancel_note: data.note || '',
    address: order?.address,
    city: order?.city,
    email: order?.email || user?.email,
    phone: order?.phone || user?.phone,
  };
  // a guest has no account to log in to: the "view your order" button opens the tracking page instead
  const link =
    (key === 'password_reset' || key === 'staff_invite') && data.link
      ? data.link
      : tpl.button_link === '/product'
        ? data.product
          ? `/product/${data.product.slug}`
          : '/shop'
        : tpl.button_link === '/appointments' && order
          ? `/appointments?number=${encodeURIComponent(order.order_number)}`
          : tpl.button_link === '/account' && order && !order.user_id
            ? `/track?number=${encodeURIComponent(order.order_number)}`
            : tpl.button_link;
  const href = /^https?:/.test(link) ? link : baseUrl + link;
  const content =
    paragraphs(tpl.body, vars, currentPaletteFor) +
    (key.startsWith('product_') && data.product
      ? productBlock(data.product, currentPaletteFor, money, baseUrl)
      : '') +
    (key.startsWith('appointment_') && data.appointment
      ? appointmentBlock(
          data.appointment,
          currentPaletteFor,
          money,
          `${dayText(data.appointment.day)}, ${timeText(data.appointment.start)}`,
        )
      : '') +
    (tr ? trackingBlock(tr, currentPaletteFor) : '') +
    (key.startsWith('return_') ? returnBlock(data.ret, currentPaletteFor, money) : '') +
    (tpl.show_order && order
      ? orderBlock(order, currentPaletteFor, money, { payment: vars.payment_method })
      : '') +
    (order?.payment_method === 'bank_transfer' &&
    data.bank &&
    ['order_placed', 'status_pending', 'appointment_booked'].includes(key)
      ? bankBlock(data.bank, order, currentPaletteFor, money)
      : '') +
    button(fill(tpl.button_text, vars, false), href, currentPaletteFor);
  const item = site.footer || {};
  const footerText = esc(
    config.design.footer_text ||
      [item.address, item.phone, item.email].filter(Boolean).join(' · ') ||
      site.brand.tagline ||
      '',
  );
  const heading = fill(tpl.heading, vars, false);
  const html = wrap(config.design.layout, {
    site,
    p: currentPaletteFor,
    design: config.design,
    heading,
    content,
    footerText,
  });
  const text = [
    heading,
    '',
    fill(tpl.body, vars, false),
    tr && (tr.tracking_number || tr.tracking_url)
      ? `\nCourier: ${tr.carrier || '-'}\nTracking no.: ${tr.tracking_number || '-'}${tr.tracking_url ? `\nTrack: ${tr.tracking_url}` : ''}`
      : '',
    order && tpl.show_order
      ? `\nOrder ${order.order_number}\n${(order.items || []).map((entry) => `- ${entry.qty} x ${entry.name}`).join('\n')}\nTotal: ${vars.total}`
      : '',
    '',
    `${tpl.button_text}: ${href}`,
  ]
    .join('\n')
    .trim();
  return { subject: fill(tpl.subject, vars, false), html, text, label: TEMPLATE_META[key].label };
}
