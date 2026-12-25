// The Console relay for WhatsApp delivery reports on a shared number: Meta reports to one address, each store gets its own part.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

Object.assign(process.env, {
  CONSOLE_DB_FILE: join(mkdtempSync(join(tmpdir(), 'warelay-')), 'console.db'),
  MOONLOOM_OWNER: 'owner@x.com',
});
const db = await import('../../scripts/lib/db.mjs');
const { relay, splitByStore, validSignature, whatsappWebhook, relayInfo } =
  await import('../../console/server/routes/whatsappRelay.mjs');

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);
const SECRET = 'app-secret';
const sign = (text, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`;
const status = (id, state, callback) => ({
  id,
  status: state,
  ...(callback ? { biz_opaque_callback_data: callback } : {}),
});
const report = (...statuses) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'waba', changes: [{ field: 'messages', value: { statuses } }] }],
});

// ---- splitting one report by store -------------------------------------------------------------------------------------------
{
  const { groups, unmatched } = splitByStore(
    report(
      status('w1', 'delivered', 'acme~m1'),
      status('w2', 'read', 'zeta~m2'),
      status('w3', 'delivered', 'acme~m3'),
      status('w4', 'sent', 'plainid'),
      status('w5', 'sent'),
    ),
  );
  assert.deepEqual(Object.keys(groups).sort(), ['acme', 'zeta']);
  assert.deepEqual(
    groups.acme.entry[0].changes[0].value.statuses.map((item) => item.id),
    ['w1', 'w3'],
  );
  assert.deepEqual(
    groups.zeta.entry[0].changes[0].value.statuses.map((item) => item.id),
    ['w2'],
  );
  assert.equal(unmatched, 2);
  assert.equal(groups.acme.entry[0].changes[0]._from, undefined);
  ok('a report is split by store; statuses with no store name are counted and left out');
}
{
  assert.equal(validSignature(SECRET, 'x', sign('x')), true);
  assert.equal(validSignature(SECRET, 'x', sign('y')), false);
  assert.equal(validSignature('', 'x', sign('x')), false);
  assert.equal(validSignature(SECRET, 'x', undefined), false);
  ok('a report is believed only with a signature made with the app secret');
}

{
  const tap = (payload) => ({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'w',
        changes: [
          {
            field: 'messages',
            value: { messages: [{ from: '9230', type: 'button', button: { payload } }] },
          },
        ],
      },
    ],
  });
  const { groups } = splitByStore(tap('confirm~acme~o1'));
  assert.deepEqual(Object.keys(groups), ['acme']);
  assert.equal(groups.acme.entry[0].changes[0].value.messages.length, 1);
  assert.equal(splitByStore(tap('something-else')).unmatched, 1);
  assert.equal(splitByStore(tap('confirm~~o1')).unmatched, 1);
  ok(
    'a tap on "Confirm order" is routed to the store named in its button; other replies are ignored',
  );
}

// ---- two stores answering on real addresses -----------------------------------------------------------------------------------
const stores = {};
const startStore = async (name, code = 200) => {
  const got = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (part) => (text += part));
    req.on('end', () => {
      got.push({ url: req.url, signature: req.headers['x-hub-signature-256'], text });
      res.writeHead(code);
      res.end('ok');
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  stores[name] = { got, server, url: `http://127.0.0.1:${server.address().port}`, code };
  return stores[name];
};
await startStore('acme');
await startStore('zeta');
const customers = () => [
  { slug: 'acme', name: 'Acme', url: stores.acme.url },
  { slug: 'zeta', name: 'Zeta', url: stores.zeta.url },
];
{
  const raw = JSON.stringify(
    report(status('w1', 'delivered', 'acme~m1'), status('w2', 'failed', 'zeta~m2')),
  );
  const bad = await relay({
    raw,
    signature: sign(raw, 'other'),
    secret: SECRET,
    customers: customers(),
  });
  assert.equal(bad.code, 401);
  assert.equal(stores.acme.got.length + stores.zeta.got.length, 0);
  ok('a report with a wrong signature is refused and goes nowhere');
  const out = await relay({ raw, signature: sign(raw), secret: SECRET, customers: customers() });
  assert.equal(out.code, 200);
  assert.equal(stores.acme.got.length, 1);
  assert.equal(stores.zeta.got.length, 1);
  const mine = stores.acme.got[0];
  assert.equal(mine.url, '/api/whatsapp/webhook');
  assert.equal(validSignature(SECRET, mine.text, mine.signature), true);
  assert.deepEqual(
    JSON.parse(mine.text).entry[0].changes[0].value.statuses.map((item) => item.id),
    ['w1'],
  );
  assert.deepEqual(
    JSON.parse(stores.zeta.got[0].text).entry[0].changes[0].value.statuses.map((item) => item.id),
    ['w2'],
  );
  ok('each store gets only its own statuses, signed so its own webhook accepts them');
}
{
  const raw = JSON.stringify(report(status('w9', 'delivered', 'ghost~m9')));
  const out = await relay({ raw, signature: sign(raw), secret: SECRET, customers: customers() });
  assert.equal(out.code, 200);
  assert.deepEqual(out.result.unknown, ['ghost']);
  ok('a report for a store the Console does not know is ignored, not retried forever');
}
{
  stores.zeta.server.close();
  const raw = JSON.stringify(
    report(status('w1', 'read', 'acme~m1'), status('w2', 'read', 'zeta~m2')),
  );
  const before = stores.acme.got.length;
  const out = await relay({ raw, signature: sign(raw), secret: SECRET, customers: customers() });
  assert.equal(out.code, 500);
  assert.equal(stores.acme.got.length, before + 1);
  assert.equal(out.result.failed[0].tag, 'zeta');
  const stats = db.get('wa_relay', 'stats');
  assert.ok(stats.failed >= 1 && stats.lastError.startsWith('zeta:'));
  ok(
    'a store that cannot be reached makes the answer 500 so Meta sends it again; the others still got theirs',
  );
}

// ---- the public web address -----------------------------------------------------------------------------------------------------
{
  const customersApi = await import('../../scripts/lib/customers.mjs');
  customersApi.saveSettings({ waAppSecret: SECRET, wa_verify_token: 'check-word-1' });
  db.put('customer', 'acme', { slug: 'acme', name: 'Acme', url: stores.acme.url });
  const front = createServer((req, res) =>
    whatsappWebhook(req, res, new URL(req.url, 'http://x')).catch(() => {
      res.writeHead(500);
      res.end('boom');
    }),
  );
  await new Promise((done) => front.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${front.address().port}/wa/webhook`;
  const good = await fetch(
    `${base}?hub.mode=subscribe&hub.verify_token=check-word-1&hub.challenge=12345`,
  );
  assert.equal(await good.text(), '12345');
  const wrong = await fetch(`${base}?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1`);
  assert.equal(wrong.status, 403);
  ok('Meta can check the address with the check word; a wrong word is refused');
  const raw = JSON.stringify(report(status('w5', 'delivered', 'acme~m5')));
  const before = stores.acme.got.length;
  const unsigned = await fetch(base, { method: 'POST', body: raw });
  assert.equal(unsigned.status, 401);
  const signed = await fetch(base, {
    method: 'POST',
    body: raw,
    headers: { 'x-hub-signature-256': sign(raw) },
  });
  assert.equal(signed.status, 200);
  assert.equal(stores.acme.got.length, before + 1);
  ok('a signed report posted to the address reaches the store; an unsigned one does not');
  front.close();
}
{
  delete process.env.CONSOLE_PUBLIC_URL;
  assert.equal(relayInfo('http://x').url, '');
  process.env.CONSOLE_PUBLIC_URL = 'https://console.example.com/';
  assert.equal(relayInfo().url, 'https://console.example.com/wa/webhook');
  ok('the Setup page gets the address to give Meta once the Console is reachable online');
}
stores.acme.server.close();
console.log(`\n${count} checks passed`);
