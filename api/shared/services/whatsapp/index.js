// WhatsApp order messages through the WhatsApp Business Platform (Cloud API). One credit per message; the shop never sends without one.
import { newId, nowIso } from '../../lib/ids.js';
import { HttpError } from '../../lib/http.js';
import { getConfig as getSite } from '../siteConfig/index.js';
import * as credits from './credits.js';
import { clean, EVENTS, paramsFor, TEMPLATES } from './templates.js';
import { moneyFn } from '../email/render.js';
import { dayText, timeText } from '../appointments/time.js';

const DEFAULT_EVENTS = Object.fromEntries(EVENTS.map((item) => [item.key, true]));
const RANK = { sent: 1, delivered: 2, read: 3 };

// ---- who may send ------------------------------------------------------------------------------------------------------------
// The service provider's side: set from the Console as secrets of the shop. In tests WHATSAPP_STUB=1 pretends to send.
export const providerReady = (env) =>
  !!(env.WHATSAPP_STUB === '1' || (env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID));
const offset = (env) => Number(env.WHATSAPP_UTC_OFFSET_MIN) || 300;

export async function getConfig(db) {
  const row = await db.first('SELECT * FROM store_whatsapp WHERE id = 1').catch(() => null); // table missing = the store has not been updated yet
  let events = {};
  try {
    events = JSON.parse(row?.events || '{}');
  } catch {
    /* unreadable choices count as the defaults */
  }
  return {
    enabled: !!Number(row?.enabled),
    tag: String(row?.tag || ''),
    events: { ...DEFAULT_EVENTS, ...events },
  };
}
export async function requireEnabled(db) {
  const cfg = await getConfig(db);
  if (!cfg.enabled)
    throw new HttpError(404, 'WhatsApp messages are not part of your plan.', {
      code: 'not_enabled',
    });
  return cfg;
}
export async function saveEvents(db, body = {}) {
  const cfg = await requireEnabled(db);
  const events = { ...cfg.events };
  for (const item of EVENTS)
    if (typeof body.events?.[item.key] === 'boolean') events[item.key] = body.events[item.key];
  await db.run(
    `INSERT INTO store_whatsapp (id, enabled, events, updated_at) VALUES (1, 1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET events = excluded.events, updated_at = excluded.updated_at`,
    [JSON.stringify(events), nowIso()],
  );
  return getConfig(db);
}

// ---- phone numbers ------------------------------------------------------------------------------------------------------------
// 0300 1234567, +92 300 1234567 and 923001234567 all become 923001234567 (the country code is Pakistan's unless the shop says otherwise).
export function normalizePhone(phone, country = '92') {
  let digits = String(phone || '').replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = country + digits.slice(1);
  else if (digits.length === 10) digits = country + digits;
  return digits.length >= 8 && digits.length <= 15 ? digits : '';
}

// ---- the call to WhatsApp ----------------------------------------------------------------------------------------------------
async function callCloudApi(env, { to, template, params, callback, button }) {
  if (env.WHATSAPP_STUB === '1') {
    if (to.endsWith('9999')) throw new Error('WhatsApp refused this number (test)');
    return { id: `stub.${newId()}` };
  }
  const url = `${(env.WHATSAPP_API_URL || 'https://graph.facebook.com').replace(/\/$/, '')}/${env.WHATSAPP_API_VERSION || 'v21.0'}/${env.WHATSAPP_PHONE_ID}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: template,
        language: { code: env.WHATSAPP_TEMPLATE_LANG || 'en' },
        components: [
          { type: 'body', parameters: params.map((text) => ({ type: 'text', text })) },
          ...(button
            ? [
                {
                  type: 'button',
                  sub_type: 'quick_reply',
                  index: '0',
                  parameters: [{ type: 'payload', payload: button }],
                },
              ]
            : []),
        ],
      },
      biz_opaque_callback_data: callback,
    }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.messages?.[0]?.id)
    throw new Error(
      clean(out.error?.error_user_msg || out.error?.message || `WhatsApp said ${res.status}`, 250),
    );
  return { id: out.messages[0].id };
}

// ---- sending one message ------------------------------------------------------------------------------------------------------
// Returns { status, error?, id }. status: sent | failed | skipped. Never throws: a message must not break the order it belongs to.
async function sendOne(context, { orderId, template, phone, params }) {
  const db = context.get('db');
  const { env } = context;
  const id = newId();
  const now = nowIso();
  const to = normalizePhone(phone, env.WHATSAPP_DEFAULT_COUNTRY || '92');
  const tag = (await getConfig(db)).tag; // the store's short name: lets the Console pass the delivery report back to this store
  const note = (status, error = null, spent = 0, waId = null) =>
    db.run(
      `INSERT INTO whatsapp_messages (id, order_id, kind, to_phone, status, error, wa_id, credits, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        orderId || null,
        template,
        to || String(phone || '').slice(0, 30),
        status,
        error,
        waId,
        spent,
        now,
        now,
      ],
    );
  if (!providerReady(env)) {
    await note('skipped', 'WhatsApp is not connected yet. Your service provider sets that up.');
    return { status: 'skipped', error: 'not connected' };
  }
  if (!to) {
    await note('skipped', 'The phone number does not look right.');
    return { status: 'skipped', error: 'bad number' };
  }
  if (!(await credits.spend(db, id, TEMPLATES[template]?.label || 'Message'))) {
    await note('skipped', 'No credits left.');
    return { status: 'skipped', error: 'no credits' };
  }
  await note('sending', null, 1);
  try {
    const sent = await callCloudApi(env, {
      to,
      template,
      params,
      callback: tag ? `${tag}~${id}` : id,
      // the button carries the shop's short name and the order, so the tap finds its way back (see applyReplies)
      button: TEMPLATES[template]?.button ? `confirm~${tag}~${orderId || 'test'}` : '',
    });
    await db.run(
      'UPDATE whatsapp_messages SET status = ?, wa_id = ?, updated_at = ? WHERE id = ?',
      ['sent', sent.id, nowIso(), id],
    );
    return { status: 'sent', id };
  } catch (error) {
    await credits.refund(db, id, 'Message did not go out');
    await db.run(
      'UPDATE whatsapp_messages SET status = ?, error = ?, updated_at = ? WHERE id = ?',
      ['failed', clean(error.message, 250), nowIso(), id],
    );
    return { status: 'failed', error: error.message };
  }
}

const money = async (db) => moneyFn(await getSite(db));
const storeName = async (db) => (await getSite(db)).brand.name;

// Called for every order email event: decides whether a WhatsApp message goes with it. Fire and forget, like emails.
export function queueWhatsApp(context, event, data) {
  const order = data?.order;
  if (!order?.phone) return;
  let template = '';
  if (event === 'order_placed') template = 'order_confirmed';
  else if (event === 'appointment_booked') template = 'appointment_confirmed';
  else if (event === 'appointment_reminder') template = 'appointment_reminder';
  else if (event === 'order_status' && order.status === 'shipped')
    template = order.fulfilment?.method === 'pickup' ? 'order_ready' : 'order_shipped';
  else if (event === 'order_status' && order.status === 'delivered') template = 'order_delivered';
  if (!template) return;
  const job = (async () => {
    const db = context.get('db');
    const cfg = await getConfig(db);
    if (!cfg.enabled || !cfg.events[TEMPLATES[template].setting]) return;
    const optin = await db.first('SELECT optin FROM order_whatsapp WHERE order_id = ?', [order.id]);
    if (!Number(optin?.optin)) return; // only shoppers who asked for it
    const done = await db.first(
      "SELECT 1 AS x FROM whatsapp_messages WHERE order_id = ? AND kind = ? AND status IN ('sent', 'delivered', 'read')",
      [order.id, template],
    );
    if (done) return;
    await sendOne(context, {
      orderId: order.id,
      template,
      phone: order.phone,
      params: paramsFor(template, order, {
        storeName: await storeName(db),
        money: await money(db),
        appointment: data.appointment
          ? {
              service: data.appointment.service,
              dayText: dayText(data.appointment.day),
              timeText: timeText(data.appointment.start),
            }
          : null,
      }),
    });
  })().catch((error) => console.error('whatsapp failed', error.message));
  try {
    context.executionCtx.waitUntil(job);
  } catch {
    /* local/test: promise just runs */
  }
}

// "Send a test": a sample confirmation to a number the owner types. Uses one credit.
export async function sendTest(context, phone) {
  const db = context.get('db');
  await requireEnabled(db);
  const out = await sendOne(context, {
    orderId: null,
    template: 'order_confirmed',
    phone,
    params: paramsFor(
      'order_confirmed',
      { customer_name: 'Test', order_number: 'TEST-0001', total: 1500 },
      { storeName: await storeName(db), money: await money(db) },
    ),
  });
  return out;
}

// ---- what the admin page shows -----------------------------------------------------------------------------------------------
export async function overview(context) {
  const db = context.get('db');
  const cfg = await getConfig(db);
  if (!cfg.enabled) return { enabled: false };
  const sum = await credits.summary(db, { offsetMin: offset(context.env) });
  const [ledger, messages, counts] = await Promise.all([
    credits.recent(db, 20),
    db.all(
      'SELECT id, order_id, kind, to_phone, status, error, created_at FROM whatsapp_messages ORDER BY created_at DESC LIMIT 30',
    ),
    db.all(
      'SELECT status, COUNT(*) AS n FROM whatsapp_messages WHERE created_at >= ? GROUP BY status',
      [sum.since],
    ),
  ]);
  const orderIds = [...new Set(messages.map((item) => item.order_id).filter(Boolean))];
  const numbers = orderIds.length
    ? await db.all(
        `SELECT id, order_number FROM orders WHERE id IN (${orderIds.map(() => '?').join(',')})`,
        orderIds,
      )
    : [];
  const byId = new Map(numbers.map((item) => [item.id, item.order_number]));
  return {
    enabled: true,
    events: cfg.events,
    eventList: EVENTS,
    templates: Object.entries(TEMPLATES).map(([key, item]) => ({
      key,
      label: item.label,
      body: item.body,
    })),
    connected: providerReady(context.env),
    credits: sum,
    status: Object.fromEntries(counts.map((item) => [item.status, Number(item.n)])),
    ledger,
    messages: messages.map((item) => ({
      ...item,
      label: TEMPLATES[item.kind]?.label || (item.kind === 'test' ? 'Test' : item.kind),
      order_number: byId.get(item.order_id) || null,
    })),
  };
}

// ---- delivery reports from WhatsApp ------------------------------------------------------------------------------------------
const hex = (buffer) =>
  [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
export async function validSignature(secret, raw, header) {
  if (!secret || !header?.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const got = header.slice(7);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < got.length; index += 1)
    diff |= got.charCodeAt(index) ^ expected.charCodeAt(index);
  return diff === 0;
}

// WhatsApp reports sent / delivered / read / failed. A failed message gives its credit back.
export async function applyReports(db, payload) {
  let handled = 0;
  for (const entry of payload?.entry || [])
    for (const change of entry.changes || [])
      for (const report of change.value?.statuses || []) {
        const row = await db.first(
          'SELECT id, status, credits FROM whatsapp_messages WHERE wa_id = ?',
          [report.id],
        );
        if (!row) continue;
        handled += 1;
        if (report.status === 'failed') {
          const reason = clean(
            report.errors?.[0]?.title ||
              report.errors?.[0]?.message ||
              'WhatsApp could not deliver it',
            250,
          );
          await db.run(
            'UPDATE whatsapp_messages SET status = ?, error = ?, updated_at = ? WHERE id = ?',
            ['failed', reason, nowIso(), row.id],
          );
          if (Number(row.credits) > 0)
            await credits.refund(db, row.id, 'Message was not delivered');
        } else if ((RANK[report.status] || 0) > (RANK[row.status] || 0)) {
          await db.run('UPDATE whatsapp_messages SET status = ?, updated_at = ? WHERE id = ?', [
            report.status,
            nowIso(),
            row.id,
          ]);
        }
      }
  return handled;
}

// A shopper tapped "Confirm order" under the confirmation message. The order goes from pending to confirmed, once.
// Returns how many orders were confirmed. Anything that does not look right is ignored (WhatsApp must always get a 200).
export async function applyReplies(db, payload) {
  const { changeStatus } = await import('../orders/index.js'); // loaded here: the order service itself sends messages
  let confirmed = 0;
  for (const entry of payload?.entry || [])
    for (const change of entry.changes || [])
      for (const message of change.value?.messages || []) {
        const data = message.button?.payload || message.interactive?.button_reply?.id || '';
        const [action, , orderId] = String(data).split('~');
        if (action !== 'confirm' || !orderId || orderId === 'test') continue;
        const mine = await db.first(
          `SELECT o.id, o.status, o.phone FROM orders o JOIN order_whatsapp w ON w.order_id = o.id AND w.optin = 1 WHERE o.id = ?`,
          [orderId],
        );
        if (!mine || mine.status !== 'pending') continue;
        // the tap must come from the number that was messaged
        const from = normalizePhone(message.from);
        if (!from || from !== normalizePhone(mine.phone)) continue;
        try {
          await changeStatus(db, mine.id, 'confirmed');
          confirmed += 1;
        } catch (error) {
          console.error('whatsapp confirm failed', error.message);
        }
      }
  return confirmed;
}

// The shopper ticked the box at checkout. Only recorded when the store offers WhatsApp updates.
export async function recordOptIn(db, orderId, on) {
  if (!on) return;
  const cfg = await getConfig(db);
  if (!cfg.enabled) return;
  await db.run(
    'INSERT INTO order_whatsapp (order_id, optin) VALUES (?, 1) ON CONFLICT (order_id) DO UPDATE SET optin = 1',
    [orderId],
  );
}
