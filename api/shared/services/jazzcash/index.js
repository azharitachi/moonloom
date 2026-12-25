// Online payments through JazzCash hosted checkout: the store's JazzCash account, starting a payment for an order, and learning
// that it was paid. An order is marked paid only from a result whose pp_SecureHash checks out against the store's Integrity Salt.
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import { getIntegrations, requirePayments } from '../store/integrations.js';
import { markPaidStatement } from '../orders/payment.js';
import * as client from './client.js';

const PROVIDER = 'jazzcash';
export const MODES = ['test', 'live'];
const FIELDS = [
  {
    key: 'merchant_id',
    label: 'Merchant ID',
    secret: false,
    help: 'From your JazzCash merchant portal.',
  },
  {
    key: 'password',
    label: 'Password',
    secret: true,
    help: 'The API password (not your portal login). Leave empty to keep the saved one.',
  },
  {
    key: 'integrity_salt',
    label: 'Integrity salt',
    secret: true,
    help: 'Signs every payment. Leave empty to keep the saved one.',
  },
];
const SETTINGS = [
  {
    key: 'form_url',
    label: 'Payment page address (optional)',
    help: 'Only if JazzCash gave you a different address. Leave empty for the usual one.',
  },
];
const json = (text) => {
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
};
const row = (db) =>
  db.first('SELECT * FROM store_payment_gateway WHERE provider = ?', [PROVIDER]).catch(() => null);
const randomHex = (number) =>
  [...crypto.getRandomValues(new Uint8Array(number))]
    .map((item) => item.toString(16).padStart(2, '0'))
    .join('');

const cfgOf = (result) => ({
  mode: MODES.includes(result?.mode) ? result.mode : 'test',
  creds: json(result?.credentials),
  settings: json(result?.settings),
});
const complete = (item) => FIELDS.every((field) => !!item.creds[field.key]);
const ready = (result) => !!result && !!Number(result.enabled) && complete(cfgOf(result));

// What the admin screen shows. Never the secrets themselves, only whether they are saved.
export async function config(db, origin = '') {
  const inte = await getIntegrations(db);
  const record = await row(db);
  const cfg = cfgOf(record);
  return {
    available: inte.payments, // the service owner switched online payments on for this store
    provider: PROVIDER,
    name: 'JazzCash',
    blurb: 'Card, JazzCash wallet and shop vouchers on JazzCash’s own payment page.',
    enabled: !!Number(record?.enabled),
    ready: ready(record),
    mode: cfg.mode,
    modes: MODES,
    fields: FIELDS.map((field) => ({
      ...field,
      set: !!cfg.creds[field.key],
      value: field.secret ? undefined : cfg.creds[field.key] || '',
    })),
    settings: SETTINGS.map((setting) => ({ ...setting, value: cfg.settings[setting.key] || '' })),
    return_url: `${origin}/api/payments/jazzcash/return`,
    ipn_url: record?.ipn_secret ? `${origin}/api/payments/jazzcash/ipn/${record.ipn_secret}` : '',
  };
}

export async function save(db, body = {}, origin = '') {
  await requirePayments(db);
  const cur = await row(db);
  const creds = json(cur?.credentials);
  for (const field of FIELDS) {
    const credential = body.credentials?.[field.key];
    if (typeof credential !== 'string') continue;
    const text = credential.trim().slice(0, 200);
    if (text || !field.secret) creds[field.key] = text;
  }
  const settings = json(cur?.settings);
  for (const setting of SETTINGS) {
    const currentSetting = body.settings?.[setting.key];
    if (typeof currentSetting === 'string') {
      const text = currentSetting.trim().slice(0, 250);
      if (
        text &&
        !/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?)[^\s<>"']*$/i.test(text)
      )
        throw badRequest('The payment page address must start with https://');
      settings[setting.key] = text;
    }
  }
  const mode = body.mode === undefined ? cur?.mode || 'test' : body.mode;
  if (!MODES.includes(mode)) throw badRequest('Choose test or live');
  const enabled = body.enabled === undefined ? !!Number(cur?.enabled) : !!body.enabled;
  if (enabled) {
    const missing = FIELDS.filter((field) => !creds[field.key]).map((field) => field.label);
    if (missing.length)
      throw badRequest(`Fill in ${missing.join(', ')} before turning JazzCash on.`);
  }
  const secret = cur?.ipn_secret || randomHex(18);
  await db.run(
    `INSERT INTO store_payment_gateway (provider, enabled, mode, credentials, settings, ipn_secret, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (provider) DO UPDATE SET enabled = excluded.enabled, mode = excluded.mode, credentials = excluded.credentials, settings = excluded.settings, ipn_secret = excluded.ipn_secret, updated_at = excluded.updated_at`,
    [
      PROVIDER,
      enabled ? 1 : 0,
      mode,
      JSON.stringify(creds),
      JSON.stringify(settings),
      secret,
      nowIso(),
    ],
  );
  return config(db, origin);
}

// The shop window asks this: may shoppers choose "Pay online"?
export async function onlineAvailable(db) {
  if (!(await getIntegrations(db)).payments) return false;
  return ready(await row(db));
}
export async function assertReady(db) {
  if (!(await onlineAvailable(db)))
    throw badRequest('Online payment is not available right now. Choose another way to pay.');
}

// ---- paying -------------------------------------------------------------------------------------------------------------------------
// A signed form for the order: the browser posts it to JazzCash. Never throws for a setup problem (the order is already placed):
// the answer says what went wrong and the shopper can try again from the order page.
export async function startPayment(db, order, { origin }) {
  if (order.payment_method !== PROVIDER) return null;
  if (await db.first('SELECT order_id FROM order_payments WHERE order_id = ?', [order.id]))
    return { paid: true };
  const record = await row(db);
  if (!(await onlineAvailable(db))) return { error: 'Online payment is not available right now.' };
  const cfg = cfgOf(record);
  const now = new Date();
  const ref = `T${client.stamp(now)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
  const amount = Math.max(1, Math.round(Number(order.total) || 0));
  const fields = await client.checkoutFields(
    cfg,
    { ref, amount, number: order.order_number },
    { returnUrl: `${origin}/api/payments/jazzcash/return`, now },
  );
  await db.run(
    `INSERT INTO gateway_payments (id, order_id, provider, provider_ref, amount, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'created', ?, ?)`,
    [newId(), order.id, PROVIDER, ref, amount, nowIso(), nowIso()],
  );
  return { form: { action: client.formUrl(cfg), fields } };
}

// Where an order stands, from what JazzCash has told us so far: 'paid' | 'pending' | 'failed'.
export async function stateOf(db, order) {
  if (await db.first('SELECT order_id FROM order_payments WHERE order_id = ?', [order.id]))
    return 'paid';
  const last = await db.first(
    'SELECT status FROM gateway_payments WHERE order_id = ? ORDER BY created_at DESC, id DESC LIMIT 1',
    [order.id],
  );
  return last?.status === 'failed' ? 'failed' : 'pending';
}

// A result from JazzCash (the shopper's return, or the IPN). Only a correctly signed result with the right amount marks an order paid.
// Returns { order_id, order_number, state, fresh } or null when it is not ours. state: 'paid' | 'pending' | 'failed' | 'unverified'
// ('unverified' = it names one of our payments but its signature or amount is wrong: the order stays unpaid and the reason is saved).
// fresh is true only the first time an order turns paid, so the confirmation emails go out once.
export async function settle(db, fields) {
  const record = await row(db);
  if (!record) return null;
  const res = await client.readResult(cfgOf(record), fields);
  if (!res.ref) return null;
  const attempt = await db.first(
    'SELECT * FROM gateway_payments WHERE provider = ? AND provider_ref = ?',
    [PROVIDER, res.ref],
  );
  if (!attempt) return null;
  const order = await db.first('SELECT id, order_number FROM orders WHERE id = ?', [
    attempt.order_id,
  ]);
  if (!order) return null;
  const now = nowIso();
  const base = { order_id: order.id, order_number: order.order_number, fresh: false };
  if (!res.valid || res.amount !== String(attempt.amount * 100)) {
    // a signed answer for a different amount is not for this payment; an unsigned one proves nothing
    await db.run(
      "UPDATE gateway_payments SET last_error = ?, updated_at = ? WHERE id = ? AND status = 'created'",
      [
        res.valid
          ? 'JazzCash answered with a different amount than the order.'
          : 'JazzCash answered, but its signature did not match the Integrity salt saved here. Check the salt and that Test or Live matches your JazzCash account.',
        now,
        attempt.id,
      ],
    );
    return { ...base, state: 'unverified' };
  }
  if (res.state === 'paid') {
    const was = await db.first('SELECT order_id FROM order_payments WHERE order_id = ?', [
      order.id,
    ]);
    await db.batch([
      markPaidStatement(order.id, {
        via: PROVIDER,
        amount: attempt.amount,
        note: 'JazzCash',
        at: now,
      }),
      [
        'UPDATE gateway_payments SET status = ?, channel = ?, last_error = NULL, updated_at = ? WHERE id = ?',
        ['paid', 'JazzCash', now, attempt.id],
      ],
    ]);
    return { ...base, state: 'paid', fresh: !was };
  }
  if (res.state === 'failed') {
    await db.run(
      "UPDATE gateway_payments SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ? AND status = 'created'",
      [res.message.slice(0, 200) || `Code ${res.code}`, now, attempt.id],
    );
  }
  return { ...base, state: res.state };
}

export async function handleIpn(db, secret, fields) {
  const record = await row(db);
  if (!record?.ipn_secret || record.ipn_secret !== secret) throw notFound('Not found');
  const out = await settle(db, fields);
  return { ok: true, out };
}
