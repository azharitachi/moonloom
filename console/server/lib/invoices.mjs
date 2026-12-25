// Manual billing for the person who runs Moonloom: invoices and receipts for each customer's subscription.
// Money moves outside this program (bank transfer, JazzCash, cash). The flow is:
//   create an invoice -> send it by email -> the customer pays and sends proof -> you check the money arrived ->
//   mark it paid -> a receipt is emailed (and, if you like, the subscription is renewed in the same step).
// Everything lives in the console's own database (never in a customer's database).
import { randomBytes } from 'node:crypto';
import * as db from '../../../scripts/lib/db.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import { findCustomer, loadSettings, updateCustomer } from '../../../scripts/lib/customers.mjs';
import { changeSubscription } from '../../../scripts/lib/ops/index.mjs';

const fail = (match) => {
  throw new UserError(match);
};
const esc = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const DAY = 86400000;
export const METHODS = ['Bank transfer', 'JazzCash', 'Easypaisa', 'Cash', 'Other'];

// ---- storage --------------------------------------------------------------------------------------------------------
// One row per invoice (kind "invoice") plus the running numbers (kind "billing"). load() gives the same shape as before.
function load() {
  const meta = db.get('billing', 'meta') || {};
  const invoices = db
    .all('invoice')
    .map((item) => item.value)
    .sort((left, right) =>
      left.issued < right.issued
        ? -1
        : left.issued > right.issued
          ? 1
          : String(left.no) < String(right.no)
            ? -1
            : 1,
    );
  return { nextInvoice: 1, nextReceipt: 1, ...meta, invoices };
}
function save(data) {
  const { invoices, ...meta } = data;
  db.put('billing', 'meta', meta);
  for (const inv of invoices) {
    const old = db.get('invoice', inv.id);
    if (JSON.stringify(old) !== JSON.stringify(inv)) db.put('invoice', inv.id, inv);
  }
}
const pad = (number) => String(number).padStart(4, '0');
const money = (number, cur) => `${cur || 'Rs.'} ${Number(number || 0).toLocaleString('en-US')}`;
const day = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// ---- settings (the sender's business details) ------------------------------------------------------------------------
export function billingSettings() {
  const settings = loadSettings();
  return {
    business: settings.bill_business || '',
    address: settings.bill_address || '',
    email: settings.bill_email || '',
    payment: settings.bill_payment || '',
    currency: settings.bill_currency || 'Rs.',
    prefix: settings.bill_prefix || 'INV-',
    receiptPrefix: settings.bill_receipt_prefix || 'RCT-',
    note: settings.bill_note || '',
    resendKey: settings.resendKey || '',
  };
}
export const emailReady = (value = billingSettings()) =>
  !!(value.resendKey && value.email && value.business);

// ---- the documents ----------------------------------------------------------------------------------------------------
// One layout for the preview, the printout and the email body. kind: 'invoice' | 'receipt'
export function renderDoc(inv, kind, value = billingSettings()) {
  const paid = kind === 'receipt';
  const no = paid ? inv.paid.receiptNo : inv.no;
  const title = paid ? 'Receipt' : 'Invoice';
  const accent = paid ? '#1d6b3a' : '#2B3060';
  const tint = paid ? '#e8f5ec' : '#eef0fa';
  const ink = '#20244A';
  const mute = '#6b6f8e';
  const line = '#e6e7f0';
  const br = (text) => esc(text).replace(/\n/g, '<br>');
  const label = (text) =>
    `<div style="font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${mute};font-weight:700;margin-bottom:6px">${text}</div>`;
  const fact = (key, other) =>
    other
      ? `<tr><td style="padding:2px 14px 2px 0;font-size:13px;color:${mute}">${key}</td><td style="padding:2px 0;font-size:13px;font-weight:600;color:${ink}">${other}</td></tr>`
      : '';
  const items = inv.lines
    .map(
      (item, index) =>
        `<tr><td style="padding:14px 16px;border-bottom:1px solid ${line};font-size:14px;color:${ink};line-height:1.45${index % 2 ? ';background:#fafbfe' : ''}">${esc(item.description)}</td><td align="right" style="padding:14px 16px;border-bottom:1px solid ${line};font-size:14px;color:${ink};white-space:nowrap${index % 2 ? ';background:#fafbfe' : ''}">${esc(money(item.amount, inv.currency))}</td></tr>`,
    )
    .join('');
  const badge = paid
    ? `<span style="display:inline-block;padding:5px 12px;border-radius:99px;background:${tint};color:${accent};font-size:12px;font-weight:800;letter-spacing:.08em">PAID</span>`
    : `<span style="display:inline-block;padding:5px 12px;border-radius:99px;background:#fff4e0;color:#9a5b00;font-size:12px;font-weight:800;letter-spacing:.04em">DUE ${esc(day(inv.due)).toUpperCase()}</span>`;
  const payBlock = paid
    ? `<div style="margin-top:26px;padding:18px 20px;border-radius:12px;background:${tint};color:${accent};font-size:14px;line-height:1.6"><div style="font-size:16px;font-weight:800">Paid in full, thank you.</div>Received ${esc(day(inv.paid.at))} by ${esc(inv.paid.method)}${inv.paid.reference ? ` (ref. ${esc(inv.paid.reference)})` : ''}.${inv.paid.extendedTo ? `<br>Your subscription is now valid until <b>${esc(day(inv.paid.extendedTo))}</b>.` : ''}</div>`
    : `<div style="margin-top:26px;padding:18px 20px;border-radius:12px;border:1px solid ${line};background:#fafbfe;font-size:14px;color:${ink};line-height:1.6">${label('How to pay')}<div>${br(value.payment || 'Please contact us for payment details.')}</div><div style="margin-top:10px;color:${mute};font-size:13px">After paying, reply to this email with a screenshot or the transaction number, and quote <b style="color:${ink}">${esc(inv.no)}</b>.</div></div>`;
  const html = `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif;max-width:680px;margin:0 auto;background:#fff;color:${ink};border-radius:14px;overflow:hidden;border:1px solid ${line}">
<div style="height:6px;background:${accent}"></div>
<div style="padding:30px 34px 34px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:top"><div style="font-size:21px;font-weight:800;letter-spacing:-.01em">${esc(value.business || 'Your business')}</div><div style="font-size:13px;color:${mute};margin-top:6px;line-height:1.55">${br(value.address)}${value.email ? `${value.address ? '<br>' : ''}${esc(value.email)}` : ''}</div></td>
<td align="right" style="vertical-align:top"><div style="font-size:28px;font-weight:800;color:${accent};letter-spacing:.04em;text-transform:uppercase">${title}</div><div style="font-size:14px;color:${mute};margin:2px 0 10px">${esc(no)}</div>${badge}</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:26px;background:#f6f7fc;border-radius:12px"><tr>
<td style="vertical-align:top;padding:18px 20px;width:50%">${label('Billed to')}<div style="font-size:15px;font-weight:700">${esc(inv.billTo.name)}</div><div style="font-size:13px;color:${mute};margin-top:3px;line-height:1.5">${inv.billTo.email ? `${esc(inv.billTo.email)}<br>` : ''}Store: ${esc(inv.customer)}</div></td>
<td style="vertical-align:top;padding:18px 20px">${label('Details')}<table role="presentation" cellpadding="0" cellspacing="0"><tbody>${fact('Issued', esc(day(inv.issued)))}${paid ? fact('Paid on', esc(day(inv.paid.at))) : fact('Due', esc(day(inv.due)))}${paid ? fact('Invoice', esc(inv.no)) : ''}${paid && inv.paid.method ? fact('Method', esc(inv.paid.method)) : ''}</tbody></table></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;border:1px solid ${line};border-radius:12px;border-collapse:separate;overflow:hidden">
<tr><td style="padding:10px 16px;background:#f6f7fc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${mute};font-weight:700">Description</td><td align="right" style="padding:10px 16px;background:#f6f7fc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${mute};font-weight:700">Amount</td></tr>
${items}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td></td><td align="right" style="width:260px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${accent};border-radius:12px"><tr><td style="padding:14px 18px;font-size:14px;font-weight:700;color:#fff;white-space:nowrap">${paid ? 'Amount received' : 'Total due'}</td><td align="right" style="padding:14px 18px;font-size:20px;font-weight:800;color:#fff;white-space:nowrap">${esc(money(inv.total, inv.currency))}</td></tr></table></td></tr></table>
${payBlock}${inv.note ? `<p style="margin:20px 0 0;font-size:13px;color:${mute};line-height:1.6">${br(inv.note)}</p>` : ''}
<div style="margin-top:28px;padding-top:16px;border-top:1px solid ${line};font-size:12px;color:#8a8fb8;line-height:1.6">${value.note ? `${br(value.note)}<br>` : ''}${value.email ? `Questions about this ${title.toLowerCase()}? Write to ${esc(value.email)}.` : `Thank you for your business.`}</div>
</div></div>`;
  const text = [
    `${title} ${no} from ${value.business}`,
    `Billed to: ${inv.billTo.name} (${inv.customer})`,
    `Issued: ${day(inv.issued)}${paid ? '' : `   Due: ${day(inv.due)}`}`,
    '',
    ...inv.lines.map((line) => `${line.description}: ${money(line.amount, inv.currency)}`),
    `${paid ? 'Amount received' : 'Total due'}: ${money(inv.total, inv.currency)}`,
    '',
    paid
      ? `Paid ${day(inv.paid.at)} by ${inv.paid.method}${inv.paid.reference ? ` (ref. ${inv.paid.reference})` : ''}. Thank you.`
      : `How to pay:\n${value.payment}\nAfter paying, reply with a screenshot or transaction number, quoting ${inv.no}.`,
  ].join('\n');
  return {
    subject: `${title} ${no} from ${value.business}`,
    html: `<!doctype html><meta charset="utf-8"><title>${esc(title)} ${esc(no)}</title><style>@media print{body{background:#fff!important}body>div{border:0!important;border-radius:0!important}}</style><body style="margin:0;padding:24px 12px;background:#f4f5fb">${html}</body>`,
    text,
  };
}

// ---- sending (Resend) -------------------------------------------------------------------------------------------------
export async function sendMail({ to, subject, html, text }, value = billingSettings()) {
  if (!value.resendKey)
    fail(
      'Add your Resend API key under Setup → Billing and emails first. (Or use "Mark as sent" if you sent it yourself.)',
    );
  if (!value.email || !value.business)
    fail('Fill in your business name and email under Setup → Billing and emails first.');
  const base = process.env.RESEND_API_BASE || 'https://api.resend.com';
  let response;
  try {
    response = await fetch(`${base}/emails`, {
      method: 'POST',
      headers: { authorization: `Bearer ${value.resendKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: `${value.business.replace(/[<>"]/g, '')} <${value.email}>`,
        to,
        subject,
        html,
        text,
        reply_to: value.email,
      }),
    });
  } catch (error) {
    fail(`Could not reach the email service: ${error.message}`);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    fail(
      `The email was not sent: ${data.message || data.error || response.status}. Check the key and that ${value.email} is a verified sender in Resend.`,
    );
  }
  return true;
}

// ---- invoices ---------------------------------------------------------------------------------------------------------
export const listInvoices = () =>
  load()
    .invoices.slice()
    .sort((left, right) => right.no.localeCompare(left.no));
const find = (data, id) =>
  data.invoices.find((invoice) => invoice.id === id) || fail('That invoice was not found.');
const stamp = (inv, text) => inv.history.push({ at: new Date().toISOString(), text });
const validEmail = (email) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);

// p: { slug, billToName, billToEmail, description, amount, months, dueDays, note }
export async function createInvoice(product) {
  const rec = await findCustomer(product.slug);
  const currentBillingSettings = billingSettings();
  const amount = Math.round(Number(product.amount));
  if (!(amount > 0)) fail('Enter the amount to charge.');
  const description = String(product.description || '').trim();
  if (!description) fail('Say what the invoice is for.');
  const email = String(product.billToEmail || '').trim();
  if (!validEmail(email)) fail('Enter the email address the invoice is sent to.');
  const months = Math.max(0, Math.min(60, parseInt(product.months, 10) || 0));
  const currentLoad = load();
  const issued = new Date().toISOString();
  const inv = {
    id: randomBytes(6).toString('hex'),
    no: `${currentBillingSettings.prefix}${pad(currentLoad.nextInvoice++)}`,
    slug: rec.slug,
    customer: rec.name,
    billTo: {
      name: String(product.billToName || rec.name)
        .trim()
        .slice(0, 120),
      email,
    },
    issued,
    due: new Date(
      Date.now() + Math.max(0, Math.min(90, parseInt(product.dueDays, 10) || 7)) * DAY,
    ).toISOString(),
    lines: [{ description: description.slice(0, 200), amount }],
    total: amount,
    currency: currentBillingSettings.currency,
    months,
    note: String(product.note || '')
      .trim()
      .slice(0, 500),
    createdBy: String(product.createdBy || ''), // who made it; the owner's invoices are not shown to anyone else
    createdByRole: String(product.createdByRole || ''),
    status: 'draft',
    sentAt: '',
    paid: null,
    history: [],
  };
  stamp(inv, 'Invoice created');
  currentLoad.invoices.push(inv);
  save(currentLoad);
  // remember the contact and price for next time
  updateCustomer(rec.slug, {
    billing: {
      name: inv.billTo.name,
      email,
      monthly: months ? Math.round(amount / months) : rec.billing?.monthly || amount,
    },
  });
  return inv;
}

export async function sendInvoice(id, { manual = false } = {}) {
  const currentLoad = load();
  const inv = find(currentLoad, id);
  if (!['draft', 'sent'].includes(inv.status))
    fail('Only an invoice that is waiting for payment can be sent.');
  if (!manual) {
    const currentRenderDoc = renderDoc(inv, 'invoice');
    await sendMail({ to: inv.billTo.email, ...currentRenderDoc });
  }
  inv.status = 'sent';
  inv.sentAt = new Date().toISOString();
  stamp(
    inv,
    manual ? 'Marked as sent (sent outside this program)' : `Emailed to ${inv.billTo.email}`,
  );
  save(currentLoad);
  return inv;
}

// The money has arrived: record it, optionally renew the store, and email the receipt.
// p: { paidOn: 'YYYY-MM-DD', method, reference, note, extend: bool, sendReceipt: bool }
export async function markPaid(id, options = {}, log = () => {}) {
  const currentLoad = load();
  const inv = find(currentLoad, id);
  if (!['draft', 'sent'].includes(inv.status))
    fail(
      inv.status === 'paid'
        ? 'This invoice is already paid.'
        : 'A cancelled invoice cannot be paid.',
    );
  const method = METHODS.includes(options.method) ? options.method : 'Other';
  const at = options.paidOn
    ? new Date(`${options.paidOn}T12:00:00Z`).toISOString()
    : new Date().toISOString();
  if (Number.isNaN(Date.parse(at))) fail('The payment date does not look right.');
  if (Date.parse(at) > Date.now() + DAY) fail('The payment date is in the future.');
  let extendedTo = '';
  if (options.extend && inv.months > 0) {
    const rec = await findCustomer(inv.slug);
    log(`Renewing ${inv.customer} by ${inv.months} month${inv.months === 1 ? '' : 's'}…`);
    const currentChangeSubscription = await changeSubscription(
      rec,
      'extend',
      { months: inv.months, note: `paid, invoice ${inv.no}` },
      log,
    );
    extendedTo = currentChangeSubscription.after.expiresAt;
  }
  const currentBillingSettings = billingSettings();
  inv.status = 'paid';
  inv.paid = {
    at,
    method,
    reference: String(options.reference || '')
      .trim()
      .slice(0, 100),
    note: String(options.note || '')
      .trim()
      .slice(0, 300),
    receiptNo: `${currentBillingSettings.receiptPrefix}${pad(currentLoad.nextReceipt++)}`,
    extendedTo,
    receiptSentAt: '',
  };
  stamp(
    inv,
    `Payment verified: ${money(inv.total, inv.currency)} by ${method}${inv.paid.reference ? `, ref. ${inv.paid.reference}` : ''}${extendedTo ? `; store renewed to ${day(extendedTo)}` : ''}`,
  );
  save(currentLoad); // saved before the email, so a failed email never loses the payment
  let emailError = '';
  if (options.sendReceipt !== false) {
    try {
      log('Emailing the receipt…');
      await sendReceipt(id);
    } catch (error) {
      emailError = error.message;
      log(`Receipt email not sent: ${error.message}`);
    }
  }
  return { invoice: load().invoices.find((invoice) => invoice.id === id), emailError };
}

export async function sendReceipt(id) {
  const currentLoad = load();
  const inv = find(currentLoad, id);
  if (inv.status !== 'paid') fail('A receipt can only be sent for a paid invoice.');
  await sendMail({ to: inv.billTo.email, ...renderDoc(inv, 'receipt') });
  inv.paid.receiptSentAt = new Date().toISOString();
  stamp(inv, `Receipt ${inv.paid.receiptNo} emailed to ${inv.billTo.email}`);
  save(currentLoad);
  return inv;
}

export function voidInvoice(id, reason = '') {
  const currentLoad = load();
  const inv = find(currentLoad, id);
  if (inv.status === 'paid') fail('A paid invoice cannot be cancelled.');
  inv.status = 'void';
  stamp(inv, `Cancelled${reason ? `: ${String(reason).slice(0, 200)}` : ''}`);
  save(currentLoad);
  return inv;
}

export const docFor = (id, kind) => {
  const inv = find(load(), id);
  if (kind === 'receipt' && inv.status !== 'paid')
    fail('There is no receipt yet: the invoice is not paid.');
  return { inv, ...renderDoc(inv, kind) };
};

// What is waiting: invoices not yet paid, and stores whose subscription is ending (or ended) with no open invoice.
// statuses: Map slug -> status from ops.status()
export function pending(customers, statuses, now = Date.now(), invoices = null) {
  const all = invoices || load().invoices;
  const open = all.filter((item) => ['draft', 'sent'].includes(item.status));
  const month = new Date(now).toISOString().slice(0, 7);
  const needs = [];
  for (const customer of customers) {
    const status = statuses.get(customer.slug);
    if (!status?.ok || !status.managed) continue;
    if (open.some((item) => item.slug === customer.slug)) continue;
    if (status.daysLeft <= 30 || !status.active)
      needs.push({
        slug: customer.slug,
        name: customer.name,
        expiresAt: status.expiresAt,
        daysLeft: status.daysLeft,
        active: status.active,
        billing: customer.billing || null,
      });
  }
  needs.sort((left, right) => Date.parse(left.expiresAt) - Date.parse(right.expiresAt));
  return {
    needs,
    waiting: {
      count: open.length,
      total: open.reduce((total, item) => total + item.total, 0),
      overdue: open.filter((item) => Date.parse(item.due) < now).length,
    },
    paidThisMonth: all
      .filter((item) => item.status === 'paid' && item.paid.at.slice(0, 7) === month)
      .reduce((total, item) => total + item.total, 0),
  };
}
