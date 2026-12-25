// Queues, sends and previews the store's emails.
import * as log from '../../repos/emailLogRepo.js';
import { getConfig } from '../siteConfig/index.js';
import * as settingsRepo from '../../repos/settingsRepo.js';
import { bankOf } from '../store/bank.js';
import { getEmailConfig } from './config.js';
import { renderEmail } from './render.js';
import { sendViaResend } from './resend.js';
import { sampleData } from './sample.js';
import { optionText } from '../../lib/options.js';
import { queueWhatsApp } from '../whatsapp/index.js';

const fromHeader = (cfg, site) =>
  `${(cfg.from_name || site.brand.name).replace(/[<>"]/g, '')} <${cfg.from_email}>`;
const baseUrlOf = (context) =>
  (context.env.PUBLIC_URL || new URL(context.req.url).origin).replace(/\/$/, '');

async function deliver(db, env, { key, to, data, baseUrl, cfg, site, bcc }) {
  const mail = renderEmail(key, data, cfg, site, baseUrl);
  const base = { template: key, to, subject: mail.subject };
  try {
    await sendViaResend(env, {
      from: fromHeader(cfg, site),
      to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo: cfg.reply_to || undefined,
    });
    await log.add(db, { ...base, status: 'sent' });
    if (bcc)
      await sendViaResend(env, {
        from: fromHeader(cfg, site),
        to: bcc,
        subject: `[Copy] ${mail.subject}`,
        html: mail.html,
        text: mail.text,
      }).catch(() => {});
    return { ok: true };
  } catch (error) {
    await log
      .add(db, { ...base, status: env.RESEND_API_KEY ? 'failed' : 'skipped', error: error.message })
      .catch(() => {});
    return { ok: false, error: error.message };
  }
}

// Fire and forget: never slows down or breaks the customer's request.
// event: 'welcome' | 'order_placed' | 'order_status' | 'tracking_update' | 'return_requested' | 'return_approved' | 'return_rejected' | 'return_received'
export function queueEmail(context, event, data) {
  queueWhatsApp(context, event, data); // the WhatsApp message that goes with this event, when the store has it
  const db = context.get('db');
  const { env } = context;
  const baseUrl = baseUrlOf(context);
  const job = (async () => {
    const cfg = await getEmailConfig(db);
    if (!cfg.enabled) return;
    const key = event === 'order_status' ? `status_${data.order.status}` : event; // 'tracking_update' is its own template
    const tpl = cfg.templates[key];
    if (!tpl?.enabled) return;
    const to = event === 'welcome' ? data.user.email : data.order.email;
    if (!to) return;
    const site = await getConfig(db);
    // a bank transfer order's email says where to send the money
    if (data.order?.payment_method === 'bank_transfer' && !data.bank)
      data = { ...data, bank: bankOf(await settingsRepo.getAll(db)) };
    await deliver(db, env, {
      key,
      to,
      data,
      baseUrl,
      cfg,
      site,
      bcc: ['order_placed', 'return_requested'].includes(event) ? cfg.admin_copy : '',
    });
  })().catch((error) => console.error('email failed', error.message));
  try {
    context.executionCtx.waitUntil(job);
  } catch {
    /* local/test: promise just runs */
  }
}

// These two links go out even when the store has switched its other emails off: without them the person is locked out.
const sendLink = async (context, key, user, link) => {
  const db = context.get('db');
  const cfg = await getEmailConfig(db);
  const site = await getConfig(db);
  if (!cfg.templates[key]) return { ok: false };
  return deliver(db, context.env, {
    key,
    to: user.email,
    data: { user, link },
    baseUrl: baseUrlOf(context),
    cfg,
    site,
  });
};
export const sendPasswordReset = (context, user, link) =>
  sendLink(context, 'password_reset', user, link);
export const sendStaffInvite = (context, user, link) =>
  sendLink(context, 'staff_invite', user, link);

// A short email to the branch that must handle an order (only when the branch has an email address).
export function queueBranchOrder(context, order) {
  const fulfilment = order?.fulfilment;
  if (!fulfilment?.branch_id) return;
  const db = context.get('db');
  const { env } = context;
  const job = (async () => {
    const row = await db.first('SELECT name, email FROM branches WHERE id = ?', [
      fulfilment.branch_id,
    ]);
    if (!row?.email) return;
    const cfg = await getEmailConfig(db);
    if (!cfg.enabled) return;
    const site = await getConfig(db);
    const esc = (content) =>
      String(content ?? '').replace(
        /[&<>"]/g,
        (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch],
      );
    const how =
      fulfilment.method === 'pickup'
        ? 'PICKUP: the customer will collect it from your branch'
        : `DELIVERY to ${order.address}, ${order.city}`;
    const lines = (order.items || []).map(
      (item) =>
        `${item.qty} × ${item.name}${optionText(item, null, { sizeFirst: true }) ? ` (${optionText(item, null, { sizeFirst: true })})` : ''}`,
    );
    const subject = `New ${fulfilment.method === 'pickup' ? 'pickup' : 'delivery'} order ${order.order_number} for ${row.name}`;
    const text = [
      how,
      '',
      `Order ${order.order_number}`,
      ...lines,
      '',
      `Customer: ${order.customer_name}, ${order.phone}`,
      `Payment: ${{ cod: 'cash', jazzcash: 'online (JazzCash)' }[order.payment_method] || 'bank transfer'}. Total: ${order.total}`,
      '',
      'Open your branch page to confirm it.',
    ].join('\n');
    const html = `<p><b>${esc(how)}</b></p><p>Order <b>${esc(order.order_number)}</b></p><ul>${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul><p>Customer: ${esc(order.customer_name)}, ${esc(order.phone)}<br>Total: ${esc(order.total)}</p><p>Open your branch page to confirm it.</p>`;
    try {
      await sendViaResend(env, {
        from: fromHeader(cfg, site),
        to: row.email,
        subject,
        html,
        text,
        replyTo: cfg.reply_to || undefined,
      });
      await log.add(db, { template: 'branch_order', to: row.email, subject, status: 'sent' });
    } catch (error) {
      await log
        .add(db, {
          template: 'branch_order',
          to: row.email,
          subject,
          status: env.RESEND_API_KEY ? 'failed' : 'skipped',
          error: error.message,
        })
        .catch(() => {});
    }
  })().catch((error) => console.error('branch email failed', error.message));
  try {
    context.executionCtx.waitUntil(job);
  } catch {
    /* local/test */
  }
}

// Emails to the people waiting for a product (kind: product_available | product_restocked | product_price_announced).
// Sends to at most `max` addresses per call (a Worker may only make so many outgoing requests at once); onSent(email) is
// called for each one that went out, so the caller can take it off the waiting list. Returns how many will be tried, or
// null when this email is switched off (then nobody is emailed and the list is kept).
export async function queueProductEmails(
  context,
  kind,
  product,
  emails,
  { max = 40, onSent } = {},
) {
  const db = context.get('db');
  const { env } = context;
  const baseUrl = baseUrlOf(context);
  const cfg = await getEmailConfig(db);
  if (!cfg.enabled || !cfg.templates[kind]?.enabled) return null;
  const batch = emails.slice(0, max);
  const job = (async () => {
    const site = await getConfig(db);
    for (const to of batch) {
      const currentDeliver = await deliver(db, env, {
        key: kind,
        to,
        data: { product },
        baseUrl,
        cfg,
        site,
      });
      if (currentDeliver.ok && onSent) await onSent(to);
    }
  })().catch((error) => console.error('product email failed', error.message));
  try {
    context.executionCtx.waitUntil(job);
  } catch {
    /* local/test: promise just runs */
  }
  return batch.length;
}

// Admin "send test": uses sample data and the draft (unsaved) config if given.
export async function sendTest(context, key, to, draft) {
  const db = context.get('db');
  const cfg = draft || (await getEmailConfig(db));
  const site = await getConfig(db);
  return deliver(db, context.env, {
    key,
    to,
    data: sampleData(site),
    baseUrl: baseUrlOf(context),
    cfg,
    site,
  });
}

export const previewEmail = async (item, key, cfg) => {
  const site = await getConfig(item.get('db'));
  return renderEmail(key, sampleData(site), cfg, site, baseUrlOf(item));
};
