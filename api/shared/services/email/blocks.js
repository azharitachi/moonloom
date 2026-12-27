// Building pieces for emails (button, order table, tracking, return, product).
import { esc } from './html.js';
import { optionText } from '../../lib/options.js';

export function button(text, href, item) {
  if (!text) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px"><tr><td style="background:${item.btnBg};border-radius:${item.btnRadius}px">
<a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:${item.btnInk};text-decoration:none;font-family:${item.body}">${esc(text)}</a></td></tr></table>`;
}

function discountLines(object, line, money) {
  if (!(object.discount > 0)) return '';
  let notes = [];
  try {
    notes = JSON.parse(object.discount_note || '[]');
  } catch {
    notes = [];
  }
  const label = notes.length ? notes.map((note) => note.name).join(', ') : 'Discount';
  return line(
    `Savings (${esc(label)}${object.coupon_code ? ` · code ${esc(object.coupon_code)}` : ''})`,
    `− ${money(object.discount)}`,
  );
}

// "Sales tax (16%) included  Rs. 138": the label and rate are the ones frozen on the order.
function taxLine(object, line, money) {
  if (!(Number(object.tax) > 0)) return '';
  let number = null;
  try {
    number = object.tax_note ? JSON.parse(object.tax_note) : null;
  } catch {
    /* an old or odd note: show the plain label */
  }
  const name = number ? `${number.label || 'Sales tax'} (${number.rate}%)` : 'Sales tax';
  return line(`${name}${Number(object.tax_included ?? 1) ? ' included' : ''}`, money(object.tax));
}
// "Delivery time: Wed 10 Dec, 9–11 am" for orders booked into a time slot.
function slotLine(object, item) {
  const slot = object.slot;
  if (!slot) return '';
  const clock = (hhmm) => {
    const hour = Number(hhmm.slice(0, 2));
    const minute = hhmm.slice(3, 5);
    return `${hour % 12 || 12}${minute === '00' ? '' : `:${minute}`} ${hour < 12 ? 'am' : 'pm'}`;
  };
  const day = new Date(`${slot.day}T00:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const label = object.fulfilment?.method === 'pickup' ? 'Pickup time' : 'Delivery time';
  return `<b style="color:${item.ink}">${label}</b>: ${esc(day)}, ${esc(clock(slot.starts_at))} – ${esc(clock(slot.ends_at))}<br>`;
}
export function orderBlock(object, item, money, labels) {
  const rows = (object.items || [])
    .map((entry) => {
      const opts = optionText(entry, null, { sizeFirst: true });
      return `<tr><td style="padding:10px 0;border-bottom:1px solid ${item.line};font-size:14px;color:${item.ink}">${esc(entry.name)}${opts ? `<br><span style="color:${item.muted};font-size:12px">${esc(opts)}</span>` : ''}</td>
<td align="right" style="padding:10px 0 10px 12px;border-bottom:1px solid ${item.line};font-size:14px;color:${item.ink};white-space:nowrap">${entry.qty} × ${esc(money(entry.price))}</td></tr>`;
    })
    .join('');
  const line = (key, value, strong) =>
    `<tr><td style="padding:4px 0;font-size:${strong ? 16 : 14}px;color:${strong ? item.ink : item.muted};${strong ? 'font-weight:700' : ''}">${key}</td><td align="right" style="padding:4px 0;font-size:${strong ? 16 : 14}px;color:${item.ink};${strong ? 'font-weight:700' : ''}">${esc(value)}</td></tr>`;
  return `<div style="margin:18px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${item.muted};font-weight:700;margin-bottom:6px">Order ${esc(object.order_number)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px">
${line('Subtotal', money(object.subtotal))}${discountLines(object, line, money)}${line('Delivery', object.shipping ? money(object.shipping) : 'Free')}${taxLine(object, line, money)}${line('Total', money(object.total), true)}</table>
<div style="margin-top:12px;padding-top:12px;border-top:1px solid ${item.line};font-size:13px;line-height:1.6;color:${item.muted}">
${
  object.fulfilment?.method === 'pickup'
    ? `<b style="color:${item.ink}">Pick up at</b><br>${esc(object.fulfilment.branch_name)}<br>${esc(object.fulfilment.branch_address || '')}${object.fulfilment.branch_phone ? `<br>${esc(object.fulfilment.branch_phone)}` : ''}<br>`
    : `<b style="color:${item.ink}">Deliver to</b><br>${esc(object.customer_name)}<br>${esc(object.address)}, ${esc(object.city)}<br>${esc(object.phone)}<br>${object.fulfilment ? `<span>From ${esc(object.fulfilment.branch_name)}</span><br>` : ''}`
}
${slotLine(object, item)}<b style="color:${item.ink}">Payment</b>: ${esc(labels.payment)}</div></div>`;
}

// Courier, tracking number and a "Track your parcel" link. Empty string when the order has no tracking.
export function trackingBlock(tr, item) {
  if (!tr || (!tr.tracking_number && !tr.tracking_url)) return '';
  const row = (key, value) =>
    value
      ? `<tr><td style="padding:3px 0;font-size:13px;color:${item.muted};width:110px">${key}</td><td style="padding:3px 0;font-size:14px;color:${item.ink};font-weight:700">${esc(value)}</td></tr>`
      : '';
  const link = tr.tracking_url
    ? `<div style="margin-top:10px"><a href="${esc(tr.tracking_url)}" style="font-size:14px;font-weight:700;color:${item.btnBg}">Track your parcel</a></div>`
    : '';
  return `<div style="margin:18px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${item.muted};font-weight:700;margin-bottom:6px">Tracking</div>
<table role="presentation" cellpadding="0" cellspacing="0">${row('Courier', tr.carrier)}${row('Tracking no.', tr.tracking_number)}</table>${link}</div>`;
}

// The items of a return, with the reason and the refund amount.
export function returnBlock(ret, item, money) {
  if (!ret) return '';
  const rows = (ret.items || [])
    .map(
      (entry) =>
        `<tr><td style="padding:6px 0;font-size:14px;color:${item.ink}">${esc(entry.name)}</td><td align="right" style="padding:6px 0;font-size:14px;color:${item.ink};white-space:nowrap">${entry.qty} × ${esc(money(entry.price))}</td></tr>`,
    )
    .join('');
  return `<div style="margin:18px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${item.muted};font-weight:700;margin-bottom:6px">Return</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<div style="margin-top:8px;font-size:13px;color:${item.muted}">Reason: <b style="color:${item.ink}">${esc(ret.reason)}</b>${ret.refund ? ` · Refund: <b style="color:${item.ink}">${esc(money(ret.refund))}</b>` : ''}</div></div>`;
}

// The product an "available / back in stock / price announced" email is about.
export function productBlock(pr, item, money, baseUrl = '') {
  const src = pr.image ? (/^https?:/.test(pr.image) ? pr.image : baseUrl + pr.image) : '';
  return `<div style="margin:18px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>${src ? `<td style="padding-right:14px"><img src="${esc(src)}" alt="" width="84" style="display:block;border-radius:${item.radius}px;max-width:84px"></td>` : ''}
<td style="font-size:15px;color:${item.ink}"><b>${esc(pr.name)}</b>${pr.price ? `<br><span style="color:${item.muted}">${esc(money(pr.price))}</span>` : ''}</td></tr></table></div>`;
}

// Bank transfer details and where to send the receipt (bank transfer orders only).
export function bankBlock(bank, order, item, money) {
  const row = (label, value) =>
    value
      ? `<tr><td style="padding:3px 12px 3px 0;font-size:13px;color:${item.muted}">${label}</td><td style="padding:3px 0;font-size:14px;color:${item.ink};font-weight:600">${esc(value)}</td></tr>`
      : '';
  const send = [
    bank.receiptWhatsapp ? `WhatsApp ${esc(bank.receiptWhatsapp)}` : '',
    bank.receiptEmail ? esc(bank.receiptEmail) : '',
  ].filter(Boolean);
  return `<div style="margin:14px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${item.muted};font-weight:700;margin-bottom:6px">Pay by bank transfer</div>
<table role="presentation" cellpadding="0" cellspacing="0">${row('Bank', bank.name)}${row('Account title', bank.title)}${row('Account number', bank.number)}${row('IBAN', bank.iban)}${row('Branch', bank.branch)}${row('Amount', money(order.total))}${row('Reference', order.order_number)}</table>
${bank.other ? `<p style="margin:8px 0 0;font-size:13px;color:${item.ink}">${esc(bank.other)}</p>` : ''}
${send.length ? `<p style="margin:10px 0 0;font-size:13px;color:${item.muted}">After paying, send a photo of the receipt with your order number to ${send.join(' or ')}.</p>` : ''}</div>`;
}

// What was booked: the service, who with, when and what it costs.
export function appointmentBlock(appointment, item, money, whenText) {
  const row = (key, value) =>
    value
      ? `<tr><td style="padding:4px 0;font-size:13px;color:${item.muted};width:110px;vertical-align:top">${key}</td><td style="padding:4px 0;font-size:14px;color:${item.ink};font-weight:700">${esc(value)}</td></tr>`
      : '';
  return `<div style="margin:18px 0 8px;padding:16px 18px;background:${item.soft};border-radius:${item.radius}px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${item.muted};font-weight:700;margin-bottom:6px">Booking ${esc(appointment.number)}</div>
<table role="presentation" cellpadding="0" cellspacing="0">${row('Service', appointment.service)}${row('With', appointment.provider)}${row('When', whenText)}${row('Takes', `${appointment.duration} minutes`)}${row('Price', money(appointment.price))}</table></div>`;
}
