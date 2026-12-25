// Marketing, start to end: the owner asks (store side), the service invoices, notes payment, starts and finishes (Console side),
// and the owner reads the results. Uses a real SQLite database for the store and a fake mail service.
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';

const dir = mkdtempSync(join(tmpdir(), 'marketing-'));
const mails = [];
const fake = http.createServer((req, res) => {
  let text = '';
  req.on('data', (part) => (text += part));
  req.on('end', () => {
    if (req.url === '/emails') mails.push(JSON.parse(text));
    res.setHeader('content-type', 'application/json');
    res.end('{"id":"m1"}');
  });
});
await new Promise((resolve) => fake.listen(4795, resolve));
Object.assign(process.env, {
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  RESEND_API_BASE: 'http://127.0.0.1:4795',
  MOONLOOM_CLOUD: '',
});

// the store's database: just the tables marketing touches
const sqlite = new DatabaseSync(':memory:');
sqlite.exec(readFileSync('db/migrations/0019_marketing.sql', 'utf8'));
sqlite.exec(`CREATE TABLE products (id TEXT PRIMARY KEY, name TEXT, slug TEXT, price INTEGER, images TEXT);
  CREATE TABLE discounts (id TEXT PRIMARY KEY, name TEXT, is_active INTEGER, created_at TEXT);
  CREATE TABLE orders (id TEXT PRIMARY KEY, total INTEGER, status TEXT, created_at TEXT);
  INSERT INTO products VALUES ('p1', 'Linen shirt', 'linen-shirt', 3500, '["/api/media/a.webp"]');
  INSERT INTO discounts VALUES ('d1', 'Eid sale', 1, '2026-01-01');`);
const store = {
  all: async (sql, args = []) => sqlite.prepare(sql).all(...args),
  first: async (sql, args = []) => sqlite.prepare(sql).get(...args) ?? null,
  run: async (sql, args = []) => sqlite.prepare(sql).run(...args),
};
const conn = {
  rows: async (sql) => sqlite.prepare(sql).all(),
  exec: async (sql) => sqlite.exec(sql),
  close: async () => {},
};

const service = await import('../../api/shared/services/marketing/index.js');
const { saveSettings, findCustomer } = await import('../../scripts/lib/customers.mjs');
const db = await import('../../scripts/lib/db.mjs');
const ops = await import('../../scripts/lib/ops/marketing.mjs');
ops.opener.connect = async () => conn;
const { pack } = await import('../../console/server/lib/marketingpack.mjs');
const ok = (text) => console.log(`  ✓ ${text}`);
const refused = (fn, match) => assert.rejects(fn, (error) => match.test(error.message));
const env = {};

// ---- the owner's side
const asked = await service.create(store, env, {
  goal: 'sales',
  kind: 'product',
  targetId: 'p1',
  platforms: ['facebook', 'tiktok'],
  budget: 10000,
  days: 14,
  note: 'Eid is near',
});
assert.equal(asked.status, 'requested');
assert.equal(asked.target_name, 'Linen shirt');
assert.equal(asked.fee, 2000);
assert.equal(asked.total, 12000);
assert.deepEqual(asked.platforms, ['facebook', 'tiktok']);
ok('a request for a product is saved with the 20% fee worked out: 10,000 + 2,000 = 12,000');
assert.equal(service.feeFor(10000, { MARKETING_FEE_PERCENT: '10' }), 1000);
ok('the fee can be changed per store');

await refused(
  () =>
    service.create(store, env, {
      goal: 'sales',
      kind: 'store',
      platforms: [],
      budget: 10000,
      days: 7,
    }),
  /at least one place/,
);
await refused(
  () =>
    service.create(store, env, {
      goal: 'sales',
      kind: 'store',
      platforms: ['facebook'],
      budget: 500,
      days: 7,
    }),
  /between 3,000/,
);
await refused(
  () =>
    service.create(store, env, {
      goal: 'sales',
      kind: 'store',
      platforms: ['facebook'],
      budget: 5000,
      days: 9,
    }),
  /how long/,
);
await refused(
  () =>
    service.create(store, env, {
      goal: 'nope',
      kind: 'store',
      platforms: ['facebook'],
      budget: 5000,
      days: 7,
    }),
  /what the ads are for/,
);
await refused(
  () =>
    service.create(store, env, {
      goal: 'sales',
      kind: 'product',
      targetId: 'missing',
      platforms: ['facebook'],
      budget: 5000,
      days: 7,
    }),
  /Choose the product/,
);
ok(
  'missing places, a tiny budget, an odd length, no goal and an unknown product are refused with plain messages',
);

await service.create(store, env, {
  goal: 'offer',
  kind: 'promotion',
  targetId: 'd1',
  platforms: ['instagram'],
  budget: 5000,
  days: 7,
});
await service.create(store, env, {
  goal: 'new',
  kind: 'store',
  platforms: ['facebook'],
  budget: 5000,
  days: 7,
});
await refused(
  () =>
    service.create(store, env, {
      goal: 'sales',
      kind: 'store',
      platforms: ['facebook'],
      budget: 5000,
      days: 7,
    }),
  /3 requests in progress/,
);
const third = (await service.list(store, env)).requests.find((item) => item.goal === 'new');
await service.cancel(store, third.id);
await service.create(store, env, {
  goal: 'sales',
  kind: 'store',
  platforms: ['facebook'],
  budget: 5000,
  days: 7,
});
ok('three requests may be open at once; cancelling one makes room');
sqlite.exec(`DELETE FROM marketing_requests WHERE id != '${asked.id}'`);

// ---- the service's side
saveSettings({
  domain: 'x.com',
  resendKey: 're_x',
  bill_business: 'Moonloom',
  bill_email: 'hello@x.com',
  business: 'Moonloom',
  email: 'hello@x.com',
  currency: 'PKR',
});
db.put('customer', 'acme', {
  slug: 'acme',
  name: 'Acme',
  adminEmail: 'owner@acme.pk',
  driver: 'd1',
  remote: true,
  url: 'https://acme.pk',
});
const rec = await findCustomer('acme');

let view = await ops.marketing(rec);
const first = view.requests[0];
assert.equal(first.next, 'Send invoice');
assert.deepEqual(
  first.pack.campaigns.map((item) => item.tool),
  ['Meta Ads Manager', 'TikTok Ads Manager'],
);
assert.equal(first.pack.campaigns[0].dailyBudget, 357); // 10,000 over 14 days is 714 a day, split over 2 ad tools
assert.match(
  first.pack.campaigns[0].link,
  /^https:\/\/acme\.pk\/product\/linen-shirt\?utm_source=facebook&utm_medium=paid&utm_campaign=ml-/,
);
assert.match(first.pack.campaigns[0].ads[0].headline, /Linen shirt from Rs\. 3,500/);
ok(
  'the Console gets a ready campaign: tools, daily budget split, the product link with tracking, and ad texts',
);

const sent = await ops.sendMarketingInvoice(rec, first.id);
assert.match(sent.invoice, /\d/);
const { listInvoices } = await import('../../console/server/lib/invoices.mjs');
const invoice = listInvoices().find((item) => item.no === sent.invoice);
assert.equal(invoice.total, 12000);
assert.equal(invoice.months, 0);
assert.equal(invoice.billTo.email, 'owner@acme.pk');
assert.match(invoice.lines[0].description, /Linen shirt on facebook, tiktok, 14 days/);
assert.equal(mails.length, 1);
assert.equal((await ops.marketing(rec)).requests[0].status, 'invoiced');
await refused(() => ops.sendMarketingInvoice(rec, first.id), /already has an invoice/);
ok(
  '"Send invoice" makes one invoice for the total, no renewal, emails it to the owner, and cannot be done twice',
);

await refused(() => ops.marketingStarted(rec, first.id), /after the payment/);
await ops.marketingPaid(rec, first.id, { method: 'Bank transfer' });
assert.equal(listInvoices().find((item) => item.no === sent.invoice).status, 'paid');
assert.equal((await ops.marketing(rec)).requests[0].status, 'paid');
ok('ads cannot start before payment; noting payment pays the invoice');

sqlite
  .prepare("INSERT INTO orders VALUES ('o1', 4000, 'delivered', ?), ('o2', 6000, 'cancelled', ?)")
  .run(new Date(Date.now() + 1000).toISOString(), new Date(Date.now() + 1000).toISOString());
await ops.marketingStarted(rec, first.id);
view = await ops.marketing(rec);
assert.equal(view.requests[0].status, 'running');
assert.deepEqual(view.requests[0].sales, { orders: 1, revenue: 4000 });
assert.match(mails.at(-1).subject, /have started/);
ok(
  'starting tells the owner by email, and the store’s orders since then are counted (cancelled ones left out)',
);

await refused(
  () =>
    ops.marketingFinished(rec, first.id, {
      spent: 20000,
      reach: 1,
      clicks: 1,
      orders: 1,
      revenue: 1,
    }),
  /more than the ad budget/,
);
await refused(
  () =>
    ops.marketingFinished(rec, first.id, {
      spent: 9000,
      reach: 'many',
      clicks: 1,
      orders: 1,
      revenue: 1,
    }),
  /must be a number/,
);
await ops.marketingFinished(rec, first.id, {
  spent: 9800,
  reach: 52000,
  clicks: 1400,
  orders: 31,
  revenue: 118000,
  note: 'Instagram did best',
});
assert.match(mails.at(-1).text, /Spent on ads: 9,800/);
ok('results are checked (spend within budget, real numbers), saved, and emailed to the owner');

const mine = (await service.list(store, env)).requests[0];
assert.equal(mine.status, 'finished');
assert.equal(mine.results.orders, 31);
assert.equal(mine.results.note, 'Instagram did best');
ok('the owner reads the results on their Marketing page');

// paid from Billing: the request moves on by itself
await service.create(store, env, {
  goal: 'sales',
  kind: 'store',
  platforms: ['facebook'],
  budget: 5000,
  days: 7,
});
const next = (await ops.marketing(rec)).requests.find((item) => item.status === 'requested');
const second = await ops.sendMarketingInvoice(rec, next.id);
const { markPaid } = await import('../../console/server/lib/invoices.mjs');
await markPaid(listInvoices().find((item) => item.no === second.invoice).id, {
  method: 'Cash',
  extend: false,
});
assert.equal(
  (await ops.marketing(rec)).requests.find((item) => item.id === next.id).status,
  'paid',
);
ok('marking the invoice paid in Billing moves the request to paid without another click');

// the store's own admin reads the stored status, so Billing's payment is pushed to the store without opening the Marketing tab
await service.create(store, env, {
  goal: 'sales',
  kind: 'store',
  platforms: ['facebook'],
  budget: 4000,
  days: 7,
});
const pushed = (await ops.marketing(rec)).requests.find((item) => item.status === 'requested');
const pushedInvoice = await ops.sendMarketingInvoice(rec, pushed.id);
await markPaid(listInvoices().find((item) => item.no === pushedInvoice.invoice).id, {
  method: 'Cash',
  extend: false,
});
assert.equal((await ops.syncMarketingPaid(rec)).moved, 1);
assert.equal(
  (await service.list(store, env)).requests.find((item) => item.id === pushed.id).status,
  'paid',
);
assert.equal((await ops.syncMarketingPaid(rec)).moved, 0);
ok(
  'a payment noted in Billing reaches the store admin at once (no need to open the Marketing tab)',
);

// pack for the whole store and for a promotion
const bare = pack(
  {
    id: 'abcdef123',
    goal: 'new',
    target_kind: 'store',
    target_name: 'The whole store',
    platforms: ['tiktok'],
    budget: 6000,
    days: 6,
  },
  { name: 'Acme', url: 'https://acme.pk/' },
  null,
);
assert.equal(bare.campaigns.length, 1);
assert.equal(bare.campaigns[0].dailyBudget, 1000);
assert.match(bare.campaigns[0].link, /^https:\/\/acme\.pk\?utm_source=tiktok/);
ok('a TikTok-only campaign for the whole store puts the whole daily budget on TikTok');

fake.close();
rmSync(dir, { recursive: true, force: true });
console.log('marketing: all checks passed');
process.exit(0);
