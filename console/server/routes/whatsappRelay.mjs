// WhatsApp delivery reports for the shared sending number.
//
// Meta lets an app have ONE webhook address, but every store sends from the same number. So Meta calls the Console, and the Console
// passes each report on to the store that sent the message. A message carries its store's short name ("acme~<message id>"), which
// WhatsApp hands back inside the report.
//
//   GET  /wa/webhook   Meta checks the address once: it must answer with the check word you saved under Setup.
//   POST /wa/webhook   a report. Checked with the app secret, split by store, and sent to each store's own /api/whatsapp/webhook.
//
// No Console sign-in is needed (Meta cannot sign in); the app secret signature is the key.
import { createHmac, timingSafeEqual } from 'node:crypto';
import * as db from '../../../scripts/lib/db.mjs';
import { listCustomers, loadSettings } from '../../../scripts/lib/customers.mjs';
import { CLOUD } from '../config.mjs';

const sign = (secret, text) => `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
export function validSignature(secret, raw, header) {
  if (!secret || !header) return false;
  const want = Buffer.from(sign(secret, raw));
  const got = Buffer.from(String(header));
  return want.length === got.length && timingSafeEqual(want, got);
}

// One report from Meta -> { acme: <the same report holding only acme's statuses>, ... }. Shoppers' own messages and reports
// without a store name are left out.
export function splitByStore(payload) {
  const groups = {};
  let unmatched = 0;
  // What carries the store's name: a delivery report has "acme~<message id>", a tap on "Confirm order" has "confirm~acme~<order id>".
  const tagOf = (kind, item) => {
    const text =
      kind === 'statuses'
        ? String(item.biz_opaque_callback_data || '')
        : String(item.button?.payload || item.interactive?.button_reply?.id || '');
    const parts = text.split('~');
    return kind === 'statuses'
      ? parts.length > 1
        ? parts[0]
        : ''
      : parts[0] === 'confirm'
        ? parts[1]
        : '';
  };
  for (const entry of payload?.entry || [])
    for (const change of entry.changes || [])
      for (const kind of ['statuses', 'messages'])
        for (const item of change.value?.[kind] || []) {
          const tag = tagOf(kind, item);
          if (!tag) {
            unmatched += 1;
            continue;
          }
          const group = (groups[tag] ||= { object: payload.object, entry: [] });
          let mine = group.entry.find((one) => one.id === entry.id);
          if (!mine) group.entry.push((mine = { id: entry.id, changes: [] }));
          let there = mine.changes.find((one) => one._from === change);
          if (!there)
            mine.changes.push(
              (there = {
                _from: change,
                field: change.field,
                value: { ...change.value, statuses: [], messages: [] },
              }),
            );
          there.value[kind].push(item);
        }
  for (const group of Object.values(groups))
    for (const mine of group.entry) for (const there of mine.changes) delete there._from;
  return { groups, unmatched };
}

const storeAddress = (rec) =>
  String(rec.domain ? `https://${rec.domain}` : rec.url || '').replace(/\/+$/, '');

// Sends each store its own part. Returns { code, text, result }. A store that cannot be reached makes the answer 500, so that
// Meta sends the report again later (a store applies a report once, so a repeat is harmless).
export async function relay({
  raw,
  signature,
  secret,
  customers = listCustomers(),
  fetcher = fetch,
  now = () => new Date().toISOString(),
}) {
  if (!validSignature(secret, raw, signature)) return { code: 401, text: 'Not allowed' };
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return { code: 400, text: 'Bad request' };
  }
  const { groups, unmatched } = splitByStore(payload);
  const result = { passed: 0, failed: [], unknown: [], unmatched };
  for (const [tag, part] of Object.entries(groups)) {
    const rec = customers.find((item) => item.slug === tag);
    const base = rec && storeAddress(rec);
    if (!base) {
      result.unknown.push(tag);
      continue;
    }
    const body = JSON.stringify(part);
    try {
      const res = await fetcher(`${base}/api/whatsapp/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-hub-signature-256': sign(secret, body) },
        body,
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`the store answered ${res.status}`);
      result.passed += 1;
    } catch (error) {
      result.failed.push({ tag, error: String(error.message || error).slice(0, 200) });
    }
  }
  const old = db.get('wa_relay', 'stats') || { received: 0, passed: 0, failed: 0 };
  db.put('wa_relay', 'stats', {
    at: now(),
    received: old.received + 1,
    passed: old.passed + result.passed,
    failed: old.failed + result.failed.length,
    lastError: result.failed[0] ? `${result.failed[0].tag}: ${result.failed[0].error}` : '',
  });
  return result.failed.length
    ? { code: 500, text: 'Try again', result }
    : { code: 200, text: 'ok', result };
}

// The address to give Meta and how it has been working, for the Setup page.
export function relayInfo(origin = '') {
  const base = String(process.env.CONSOLE_PUBLIC_URL || (CLOUD ? origin : '')).replace(/\/+$/, '');
  const stats = db.get('wa_relay', 'stats') || null;
  return { url: base ? `${base}/wa/webhook` : '', stats };
}

// The public web side (see index.mjs).
export async function whatsappWebhook(req, res, url) {
  const settings = loadSettings();
  const reply = (code, text) => {
    res.writeHead(code, {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    });
    res.end(text);
  };
  if (req.method === 'GET') {
    const word = settings.wa_verify_token;
    if (
      word &&
      url.searchParams.get('hub.verify_token') === word &&
      url.searchParams.get('hub.mode') === 'subscribe'
    )
      return reply(200, url.searchParams.get('hub.challenge') || '');
    return reply(403, 'Not allowed');
  }
  if (req.method !== 'POST') return reply(405, 'Not allowed');
  let raw = '';
  for await (const item of req) {
    raw += item;
    if (raw.length > 1e6) return reply(413, 'Too much data');
  }
  const out = await relay({
    raw,
    signature: req.headers['x-hub-signature-256'],
    secret: settings.waAppSecret,
  });
  if (out.code === 500)
    console.error(`[console] WhatsApp relay: ${JSON.stringify(out.result.failed)}`);
  return reply(out.code, out.text);
}
