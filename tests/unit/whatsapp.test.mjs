// WhatsApp credits and messages: the ledger and month carry-over, one credit per message, refunds, opt-in, templates and delivery reports.
// Runs on an in-memory SQLite with the real tables from migration 0022.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as credits from '../../api/shared/services/whatsapp/credits.js';
import * as wa from '../../api/shared/services/whatsapp/index.js';
import { paramsFor } from '../../api/shared/services/whatsapp/templates.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('CREATE TABLE orders (id TEXT PRIMARY KEY, order_number TEXT)');
sqlite.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
sqlite.exec('CREATE TABLE store_version (id INTEGER PRIMARY KEY, n INTEGER)');
sqlite.exec('INSERT INTO store_version VALUES (1, 1)');
sqlite.exec("INSERT INTO orders VALUES ('o1','ML-1'),('o2','ML-2')");
sqlite.exec(
  readFileSync(new URL('../../db/migrations/0022_whatsapp.sql', import.meta.url), 'utf8'),
);
sqlite.exec(
  readFileSync(new URL('../../db/migrations/0023_whatsapp_tag.sql', import.meta.url), 'utf8'),
);
const db = {
  run: async (query, item = []) => ({
    changes: Number(sqlite.prepare(query).run(...item).changes),
  }),
  first: async (query, item = []) => sqlite.prepare(query).get(...item) || null,
  all: async (query, item = []) => sqlite.prepare(query).all(...item),
};
let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);

// ---- credits: top up, spend, refund ----------------------------------------------------------------------------------------
assert.equal(await credits.balance(db), 0);
assert.equal(await credits.spend(db, 'm0'), false);
ok('with no credits nothing is spent');
await credits.topUp(db, { credits: 2, paid: 12, note: 'Test' });
assert.equal(await credits.spend(db, 'm1'), true);
assert.equal(await credits.spend(db, 'm2'), true);
assert.equal(await credits.spend(db, 'm3'), false);
assert.equal(await credits.balance(db), 0);
ok('each message takes one credit and the last one cannot be spent twice');
assert.equal(await credits.refund(db, 'm2'), true);
assert.equal(await credits.refund(db, 'm2'), false);
assert.equal(await credits.balance(db), 1);
ok('a refund gives one credit back, once');
await assert.rejects(credits.topUp(db, { credits: 0 }), /whole number/);
await assert.rejects(credits.topUp(db, { credits: 'x' }), /whole number/);
ok('a top-up must be a whole number of credits');

// ---- the month: what carried over, what was added and used -----------------------------------------------------------------
{
  const fresh = new DatabaseSync(':memory:');
  fresh.exec(
    readFileSync(new URL('../../db/migrations/0022_whatsapp.sql', import.meta.url), 'utf8'),
  );
  const other = {
    run: async (query, params = []) => ({
      changes: Number(fresh.prepare(query).run(...params).changes),
    }),
    first: async (query, params = []) => fresh.prepare(query).get(...params) || null,
    all: async (query, params = []) => fresh.prepare(query).all(...params),
  };
  const put = (id, kind, amount, at) =>
    fresh
      .prepare('INSERT INTO whatsapp_credits (id, kind, credits, created_at) VALUES (?,?,?,?)')
      .run(id, kind, amount, at);
  put('a', 'topup', 100, '2026-11-10T08:00:00.000Z'); // last month
  put('b', 'use', -30, '2026-11-20T08:00:00.000Z'); // last month
  put('c', 'topup', 50, '2026-12-03T08:00:00.000Z'); // this month
  put('d', 'use', -10, '2026-12-05T08:00:00.000Z');
  put('e', 'use', -1, '2026-12-06T08:00:00.000Z');
  put('f', 'refund', 1, '2026-12-06T09:00:00.000Z');
  const sum = await credits.summary(other, { now: new Date('2026-12-18T10:00:00Z') });
  assert.deepEqual(
    [sum.balance, sum.carried, sum.added, sum.used, sum.month],
    [110, 70, 50, 10, 'December 2026'],
  );
  ok(
    'unused credits carry over: 70 left from November, 50 added, 10 used (a refunded message is not counted) = 110',
  );
  assert.equal(credits.monthStart(new Date('2026-12-31T20:00:00Z')), '2026-12-31T19:00:00.000Z'); // 1 Jan in Pakistan
  assert.equal(credits.monthStart(new Date('2026-12-18T10:00:00Z')), '2026-11-30T19:00:00.000Z');
  ok('the month starts at midnight Pakistan time');
}

// ---- sending ------------------------------------------------------------------------------------------------------------------
const sent = [];
const makeContext = (env) => {
  const vars = new Map([['db', db]]);
  return { env, get: (key) => vars.get(key), executionCtx: { waitUntil: (job) => sent.push(job) } };
};
const env = { WHATSAPP_STUB: '1' };
const context = makeContext(env);
const order = (extra = {}) => ({
  id: 'o1',
  order_number: 'ML-1',
  customer_name: 'Sara Khan',
  phone: '0300 1234567',
  total: 2500,
  status: 'pending',
  ...extra,
});
const flush = async () => {
  while (sent.length) await sent.shift();
};

assert.equal(wa.normalizePhone('0300 1234567'), '923001234567');
assert.equal(wa.normalizePhone('+92 300-1234567'), '923001234567');
assert.equal(wa.normalizePhone('3001234567'), '923001234567');
assert.equal(wa.normalizePhone('923001234567'), '923001234567');
assert.equal(wa.normalizePhone('12'), '');
ok('phone numbers become international digits');

const params = paramsFor(
  'order_shipped',
  order({ tracking: { carrier: 'TCS', tracking_number: 'T1' } }),
  {
    storeName: 'Voltix',
    money: (amount) => `Rs. ${amount}`,
  },
);
assert.deepEqual(params, ['Sara', 'ML-1', 'Voltix', 'Courier: TCS, tracking number T1.']);
assert.deepEqual(
  paramsFor('order_confirmed', order(), { storeName: 'V', money: (amount) => `Rs. ${amount}` }),
  ['Sara', 'ML-1', 'V', 'Rs. 2500'],
);
ok('the numbered gaps of a template are filled in order, with no line breaks');

// the feature is off until the service provider switches it on
{
  wa.queueWhatsApp(context, 'order_placed', { order: order() });
  await flush();
  assert.equal((await db.all('SELECT * FROM whatsapp_messages')).length, 0);
  ok('off: nothing is sent');
}

const turnOn = (events = '{}') =>
  sqlite
    .prepare(
      'INSERT OR REPLACE INTO store_whatsapp (id, enabled, events, updated_at) VALUES (1, 1, ?, ?)',
    )
    .run(events, new Date().toISOString());
turnOn();
const messages = () => db.all('SELECT * FROM whatsapp_messages ORDER BY rowid');

{
  wa.queueWhatsApp(context, 'order_placed', { order: order() });
  await flush();
  assert.equal((await messages()).length, 0);
  ok('on, but the shopper did not tick the box: nothing is sent');
}
sqlite.exec("INSERT INTO order_whatsapp VALUES ('o1', 1)");
{
  await credits.topUp(db, { credits: 3, note: 'two for orders, one spare' });
  const before = await credits.balance(db);
  wa.queueWhatsApp(context, 'order_placed', { order: order() });
  await flush();
  const rows = await messages();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'sent');
  assert.equal(rows[0].kind, 'order_confirmed');
  assert.equal(rows[0].to_phone, '923001234567');
  assert.equal(await credits.balance(db), before - 1);
  ok('ticked and paid for: one confirmation goes out and costs one credit');
  wa.queueWhatsApp(context, 'order_placed', { order: order() });
  await flush();
  assert.equal((await messages()).length, 1);
  ok('the same message is never sent twice for one order');
}
{
  wa.queueWhatsApp(context, 'order_status', {
    order: order({ status: 'shipped', tracking: { carrier: 'TCS', tracking_number: 'T9' } }),
  });
  wa.queueWhatsApp(context, 'order_status', { order: order({ status: 'confirmed' }) });
  await flush();
  const kinds = (await messages()).map((item) => item.kind);
  assert.deepEqual(kinds, ['order_confirmed', 'order_shipped']);
  ok('shipped sends a message; other status changes do not');
  wa.queueWhatsApp(context, 'order_status', {
    order: order({ status: 'delivered', fulfilment: { method: 'pickup' } }),
  });
  await flush();
  assert.equal((await messages()).at(-1).kind, 'order_delivered');
  ok('delivered sends its own message');
}
{
  // the store turns a message off
  turnOn(JSON.stringify({ order_delivered: false }));
  sqlite.exec("INSERT INTO order_whatsapp VALUES ('o2', 1)");
  wa.queueWhatsApp(context, 'order_status', {
    order: order({ id: 'o2', order_number: 'ML-2', status: 'delivered' }),
  });
  await flush();
  assert.equal((await messages()).filter((item) => item.order_id === 'o2').length, 0);
  ok('a message the store switched off is not sent');
  turnOn();
}
{
  // out of credits: skipped, not sent, no debt
  const left = await credits.balance(db);
  for (let index = 0; index < left; index += 1) await credits.spend(db, `x${index}`);
  wa.queueWhatsApp(context, 'order_status', {
    order: order({ id: 'o2', order_number: 'ML-2', status: 'delivered' }),
  });
  await flush();
  const last = (await messages()).at(-1);
  assert.equal(last.status, 'skipped');
  assert.match(last.error, /No credits/);
  assert.equal(await credits.balance(db), 0);
  ok('with no credits the message is skipped and the balance stays at zero');
}
{
  // a number WhatsApp refuses: the credit comes back
  await credits.topUp(db, { credits: 2 });
  sqlite.exec("INSERT INTO orders VALUES ('o3','ML-3')");
  sqlite.exec("INSERT INTO order_whatsapp VALUES ('o3', 1)");
  wa.queueWhatsApp(context, 'order_placed', {
    order: order({ id: 'o3', order_number: 'ML-3', phone: '0300 0009999' }),
  });
  await flush();
  const last = (await messages()).at(-1);
  assert.equal(last.status, 'failed');
  assert.equal(await credits.balance(db), 2);
  ok('a message that cannot go out is marked failed and its credit is given back');
}
{
  // not connected: no credit used
  const off = makeContext({});
  sqlite.exec("INSERT INTO orders VALUES ('o4','ML-4')");
  sqlite.exec("INSERT INTO order_whatsapp VALUES ('o4', 1)");
  wa.queueWhatsApp(off, 'order_placed', { order: order({ id: 'o4', order_number: 'ML-4' }) });
  await flush();
  const last = (await messages()).at(-1);
  assert.equal(last.status, 'skipped');
  assert.equal(await credits.balance(db), 2);
  ok('when the service provider has not connected WhatsApp, nothing is spent');
}

// ---- delivery reports -----------------------------------------------------------------------------------------------------------
{
  const row = (await messages()).find(
    (item) => item.kind === 'order_confirmed' && item.status === 'sent',
  );
  await wa.applyReports(db, {
    entry: [{ changes: [{ value: { statuses: [{ id: row.wa_id, status: 'delivered' }] } }] }],
  });
  assert.equal(
    (await db.first('SELECT status FROM whatsapp_messages WHERE id = ?', [row.id])).status,
    'delivered',
  );
  await wa.applyReports(db, {
    entry: [{ changes: [{ value: { statuses: [{ id: row.wa_id, status: 'sent' }] } }] }],
  });
  assert.equal(
    (await db.first('SELECT status FROM whatsapp_messages WHERE id = ?', [row.id])).status,
    'delivered',
  );
  ok('delivery reports move a message forward, never back');
  const before = await credits.balance(db);
  await wa.applyReports(db, {
    entry: [
      {
        changes: [
          {
            value: {
              statuses: [
                { id: row.wa_id, status: 'failed', errors: [{ title: 'Not on WhatsApp' }] },
              ],
            },
          },
        ],
      },
    ],
  });
  const after = await db.first('SELECT status, error FROM whatsapp_messages WHERE id = ?', [
    row.id,
  ]);
  assert.deepEqual([after.status, after.error], ['failed', 'Not on WhatsApp']);
  assert.equal(await credits.balance(db), before + 1);
  await wa.applyReports(db, {
    entry: [{ changes: [{ value: { statuses: [{ id: row.wa_id, status: 'failed' }] } }] }],
  });
  assert.equal(await credits.balance(db), before + 1);
  ok('a failed report refunds the credit once');
}
{
  const body = '{"a":1}';
  const good = `sha256=${createHmac('sha256', 'SECRET').update(body).digest('hex')}`;
  assert.equal(await wa.validSignature('SECRET', body, good), true);
  assert.equal(await wa.validSignature('OTHER', body, good), false);
  assert.equal(await wa.validSignature('SECRET', `${body} `, good), false);
  assert.equal(await wa.validSignature('', body, good), false);
  assert.equal(await wa.validSignature('SECRET', body, undefined), false);
  ok('a report is believed only when its signature matches the app secret');
}
{
  const view = await wa.overview({ ...context, get: context.get, env });
  assert.equal(view.credits.balance, await credits.balance(db));
  assert.ok(view.messages.length && view.templates.length === 4 && view.connected);
  ok('the admin overview has the balance, messages and templates');
}
// ---- the Console's side: switching on, topping up and reading the month (the SQL it runs on a store's database) ------------------
{
  const core = await import('../../scripts/lib/subscription-core.mjs');
  const fresh = new DatabaseSync(':memory:');
  fresh.exec('CREATE TABLE store_version (id INTEGER PRIMARY KEY, n INTEGER)');
  fresh.exec('INSERT INTO store_version VALUES (1, 1)');
  fresh.exec(
    readFileSync(new URL('../../db/migrations/0022_whatsapp.sql', import.meta.url), 'utf8'),
  );
  const consoleDb = {
    rows: async (query) => fresh.prepare(query).all(),
    exec: async (query) => fresh.exec(query),
  };
  assert.equal((await core.readWhatsapp(consoleDb)).enabled, false);
  await core.writeWhatsapp(consoleDb, { enabled: true });
  assert.equal((await core.readWhatsapp(consoleDb)).enabled, true);
  assert.equal(
    fresh.prepare('SELECT n FROM store_version').get().n,
    2,
    'the store is told to forget what it remembered',
  );
  await core.addWhatsappCredits(consoleDb, {
    id: 'c1',
    credits: 100,
    paid: 600,
    note: 'Bank transfer',
  });
  fresh
    .prepare(
      "INSERT INTO whatsapp_credits (id, kind, credits, created_at) VALUES ('old', 'topup', 40, '2020-01-01T00:00:00.000Z')",
    )
    .run();
  fresh
    .prepare(
      "INSERT INTO whatsapp_credits (id, kind, credits, created_at) VALUES ('u1', 'use', -3, ?)",
    )
    .run(new Date().toISOString());
  const view = await core.readWhatsapp(consoleDb);
  assert.deepEqual([view.balance, view.carried, view.added, view.used], [137, 40, 100, 3]);
  assert.equal(view.recent[0].credits !== 0, true);
  ok(
    'the Console reads the month the same way the store does, and adds credits with the amount paid',
  );
  await core.writeWhatsapp(consoleDb, { enabled: false });
  assert.equal((await core.readWhatsapp(consoleDb)).balance, 137);
  ok('switching it off keeps the credits');
}
// ---- the store's short name travels with each message ----------------------------------------------------------------------
{
  const { createServer } = await import('node:http');
  const seen = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (part) => (text += part));
    req.on('end', () => {
      seen.push(JSON.parse(text));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ messages: [{ id: `wamid.${seen.length}` }] }));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const live = makeContext({
    WHATSAPP_TOKEN: 't',
    WHATSAPP_PHONE_ID: '123',
    WHATSAPP_API_URL: `http://127.0.0.1:${server.address().port}`,
  });
  await credits.topUp(db, { credits: 5, note: 'for the tag check' });
  await wa.sendTest(live, '0300 1112223');
  assert.match(seen[0].biz_opaque_callback_data, /^[\w-]+$/);
  assert.ok(!seen[0].biz_opaque_callback_data.includes('~'));
  ok('without a store name the message carries only its own id');
  sqlite.prepare('UPDATE store_whatsapp SET tag = ? WHERE id = 1').run('acme');
  await wa.sendTest(live, '0300 1112223');
  assert.match(seen[1].biz_opaque_callback_data, /^acme~[\w-]+$/);
  const row = sqlite.prepare('SELECT id FROM whatsapp_messages ORDER BY rowid DESC LIMIT 1').get();
  assert.equal(seen[1].biz_opaque_callback_data, `acme~${row.id}`);
  ok('with the store name set by the Console, the message carries "acme~<message id>"');
  server.close();
}
// ---- confirming the order from WhatsApp -------------------------------------------------------------------------------------
{
  const { createServer } = await import('node:http');
  const bodies = [];
  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (part) => (text += part));
    req.on('end', () => {
      bodies.push(JSON.parse(text));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ messages: [{ id: `wamid.btn${bodies.length}` }] }));
    });
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const live = makeContext({
    WHATSAPP_TOKEN: 't',
    WHATSAPP_PHONE_ID: '1',
    WHATSAPP_API_URL: `http://127.0.0.1:${server.address().port}`,
  });
  await credits.topUp(db, { credits: 3, note: 'button check' });
  sqlite.exec("INSERT INTO orders VALUES ('o9','ML-4')");
  sqlite.exec("INSERT INTO order_whatsapp VALUES ('o9', 1)");
  wa.queueWhatsApp(live, 'order_placed', { order: order({ id: 'o9', order_number: 'ML-4' }) });
  await flush();
  const button = bodies.at(-1).template.components.find((item) => item.type === 'button');
  assert.equal(button.sub_type, 'quick_reply');
  assert.equal(button.parameters[0].payload, 'confirm~acme~o9');
  ok('the confirmation message carries a Confirm order button that names the store and the order');
  await wa.sendTest(live, '0300 1112223');
  assert.equal(
    bodies.at(-1).template.components.find((item) => item.type === 'button').parameters[0].payload,
    'confirm~acme~test',
  );
  ok(
    'the test message has the button too (WhatsApp wants every button filled in) but confirms nothing',
  );
  server.close();
}
console.log(`\n${count} checks passed`);
