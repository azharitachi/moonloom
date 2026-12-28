// Browser tests for the operator Console: every screen, who sees what, signing by email, the emailed code before risky actions,
// the store workflow and the caches. Runs the real Console server (people are posed with headers, like the unit tests) with a
// stand-in for Resend, and drives it in Chromium. `node tests/e2e/run.mjs` runs it after the shop tests; `node tests/e2e/console.mjs` runs it alone.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { eq, ok, REPORT, results, state, step } from './harness.mjs';
import { TERMS } from '../contract-terms.mjs';

const PORT = 4790;
const MAIL_PORT = 4791;
const BASE = `http://127.0.0.1:${PORT}`;
const sentMail = [];
const fakeResend = createServer((req, res) => {
  let text = '';
  req.on('data', (event) => (text += event));
  req.on('end', () => {
    sentMail.push(JSON.parse(text));
    res.setHeader('content-type', 'application/json');
    res.end('{"id":"1"}');
  });
});
await new Promise((resolve) => fakeResend.listen(MAIL_PORT, '127.0.0.1', resolve));

// ---- the Console's data: stores, people, invoices (written before the server starts)
const dir = mkdtempSync(join(tmpdir(), 'console-e2e-'));
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_OWNER: 'owner@x.com',
  MOONLOOM_CLOUD: '',
  RESEND_API_BASE: `http://127.0.0.1:${MAIL_PORT}`,
  CONSOLE_PUBLIC_URL: BASE,
  MOONLOOM_STEPUP: '',
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
const { saveSettings } = await import('../../scripts/lib/customers.mjs');
const td = await import('../../console/server/lib/teamdata.mjs');
saveSettings({ bill_business: 'Acme Co', bill_email: 'billing@acme.test', resendKey: 're_test' });
const STORES = {
  acme: { name: 'Acme Traders', createdBy: 'm@x.com' },
  beta: { name: 'Beta Mart' },
  live1: { name: 'Live Shop', remote: true },
  delta: { name: 'Delta Goods', createdBy: 'm@x.com' },
  gamma: { name: 'Gamma Shop', createdBy: 'p@x.com' },
};
for (const [slug, info] of Object.entries(STORES))
  db.put('customer', slug, {
    slug,
    name: info.name,
    adminEmail: 'a@a.com',
    driver: 'd1',
    preset: 'general',
    remote: !!info.remote,
    createdBy: info.createdBy || '',
  });
// a store an admin brought in when a@x.com and b@x.com were the admins; both have signed its contract
const ctlib = await import('../../console/server/lib/contracts.mjs');
db.put('customer', 'circle-shop', {
  slug: 'circle-shop',
  name: 'Circle Shop',
  adminEmail: 'a@a.com',
  driver: 'd1',
  preset: 'general',
  remote: false,
  createdBy: 'a@x.com',
  createdByRole: 'admin',
});
const circleContract = ctlib.build({
  store: 'Circle Shop',
  slug: 'circle-shop',
  circle: ['a@x.com', 'b@x.com'],
  holder: 'a@x.com',
});
circleContract.signatures = ['a@x.com', 'b@x.com'].map((email) => ({
  email,
  name: email,
  at: circleContract.createdAt,
  ip: '',
  agent: '',
  via: 'app',
  hash: circleContract.hash,
}));
ctlib.save(circleContract);
db.put('invoice', 'aaa111', {
  id: 'aaa111',
  slug: 'acme',
  no: 'INV-0001',
  customer: 'Acme Traders',
  status: 'sent',
  total: 100,
  due: '2027-01-01',
  currency: 'Rs.',
  lines: [],
  history: [],
});
db.put('team', 'a@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'b@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'm@x.com', { role: 'manager', hash: 'x', added: '' });
td.sign({ email: 'm@x.com', name: 'Sara Khan', accept: true, via: 'email' }); // m@x.com has signed the agreement already

// ---- a month of real money: stores brought in by two sales partners, an admin and the company, with their contracts and invoices.
// The commission page is checked against figures worked out by hand (see "console-commission-math").
const MONTH = new Date().toISOString().slice(0, 7);
const shiftMonth = (key, by) => {
  const date = new Date(`${key}-15T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 7);
};
const LAST = shiftMonth(MONTH, -1);
const NEXT = shiftMonth(MONTH, 1);
const MONEY = [
  // by: who brought it in ('' = the company); paid: payments received this month; extra: payments that must NOT count
  {
    slug: 'alpha-ps',
    name: 'Alpha Foods',
    by: 'p1@x.com',
    commission: 10,
    share: 50,
    cost: 500,
    paid: [
      [60000, `${MONTH}-15T10:00:00.000Z`],
      [5000, `${MONTH}-01T00:00:00.000Z`],
    ],
    extra: [[1234, `${NEXT}-01T00:00:00.000Z`]],
  },
  {
    slug: 'bravo-ps',
    name: 'Bravo Home',
    by: 'p1@x.com',
    commission: 12.5,
    share: 40,
    cost: 200,
    paid: [[30000, `${MONTH}-20T09:00:00.000Z`]],
    extra: [[99999, `${LAST}-28T09:00:00.000Z`]],
  },
  {
    slug: 'charlie-ps',
    name: 'Charlie Gifts',
    by: 'p2@x.com',
    commission: 8,
    share: 60,
    cost: 5000,
    paid: [[20000, `${MONTH}-10T09:00:00.000Z`]],
    extra: [],
  },
  {
    slug: 'delta-ad',
    name: 'Delta Toys',
    by: 'ad1@x.com',
    admin: true,
    commission: 10,
    share: 25,
    cost: 100,
    paid: [[10000, `${MONTH}-05T09:00:00.000Z`]],
    extra: [],
  },
  {
    slug: 'echo-co',
    name: 'Echo Books',
    by: '',
    commission: 15,
    share: 50,
    cost: 300,
    paid: [[8000, `${MONTH}-07T09:00:00.000Z`]],
    extra: [],
  },
  {
    slug: 'foxtrot-ps',
    name: 'Foxtrot Wear',
    by: 'p2@x.com',
    commission: 10,
    share: 30,
    cost: 0,
    paid: [],
    extra: [],
    unpaid: 7000,
  },
  {
    slug: 'golf-ps',
    name: 'Golf Garden',
    by: 'p1@x.com',
    commission: 10,
    share: 50,
    cost: 100,
    paid: [],
    extra: [],
    start: `${NEXT}-01`,
  },
  {
    slug: 'hotel-ps',
    name: 'Hotel Hobby',
    by: 'p2@x.com',
    commission: 7.5,
    share: 33,
    cost: 0.5,
    paid: [[1234.56, `${MONTH}-12T09:00:00.000Z`]],
    extra: [],
  },
];
let invoiceNo = 900;
// every contract here is signed by everyone, so these stores sit quietly at the bottom of the Contracts list and no other test is waiting on them
function seedMoney() {
  for (const item of MONEY) {
    db.put('customer', item.slug, {
      slug: item.slug,
      name: item.name,
      adminEmail: 'a@a.com',
      driver: 'd1',
      preset: 'general',
      remote: false,
      createdBy: item.by,
      createdByRole: item.admin ? 'admin' : item.by ? 'manager' : '',
    });
    const isPartner = item.by && !item.admin;
    const contract = ctlib.build({
      store: item.name,
      slug: item.slug,
      partner: isPartner ? item.by : '',
      holder: item.admin ? item.by : '',
      circle: item.admin ? [item.by] : null,
      terms: ctlib.cleanTerms({
        ownerName: 'Test Owner',
        ownerPhone: '+92 300 1234567',
        ownerId: '3520112345671',
        ownerAddress: 'Shop 4, Main Market, Lahore',
        commission: item.commission,
        share: item.share,
        cost: item.cost,
        package: [],
        startDate: item.start || `${MONTH}-01`,
      }),
    });
    const signers = item.admin
      ? [item.by]
      : ['owner@x.com', 'a@x.com', 'b@x.com', ...(isPartner ? [item.by] : [])];
    contract.signatures = signers.map((email) => ({
      email,
      name: email,
      at: contract.createdAt,
      ip: '',
      agent: '',
      via: 'app',
      hash: contract.hash,
    }));
    ctlib.save(contract);
    const invoice = (total, status, paidAt) => {
      invoiceNo += 1;
      db.put('invoice', `mm${invoiceNo}`, {
        id: `mm${invoiceNo}`,
        slug: item.slug,
        no: `INV-${invoiceNo}`,
        customer: item.name,
        status,
        total,
        due: '2027-01-01',
        currency: 'Rs.',
        lines: [],
        history: [],
        ...(paidAt ? { paid: { at: paidAt, method: 'Bank transfer' } } : {}),
      });
    };
    for (const [total, at] of [...item.paid, ...item.extra]) invoice(total, 'paid', at);
    if (item.unpaid) invoice(item.unpaid, 'sent');
  }
  // the two sales partners have signed the agreement; the admin ad1@x.com is not added to the team, because every admin there must sign every store's contract
  for (const email of ['p1@x.com', 'p2@x.com'])
    td.sign({ email, name: `Partner ${email.split('@')[0]}`, accept: true, via: 'email' });
}

// a store the owner set up, with money in and out: nobody below the owner may see it or have it in their figures
const OWNER_STORE = 'omega-ow';
db.put('customer', OWNER_STORE, {
  slug: OWNER_STORE,
  name: 'Omega Secret',
  adminEmail: 'a@a.com',
  driver: 'd1',
  preset: 'general',
  remote: false,
  createdBy: 'owner@x.com',
  createdByRole: 'owner',
});
for (const [id, total, status, paidAt] of [
  ['om1', 7777, 'paid', `${MONTH}-09T09:00:00.000Z`],
  ['om2', 4321, 'sent', ''],
]) {
  db.put('invoice', id, {
    id,
    slug: OWNER_STORE,
    no: `INV-${id}`,
    customer: 'Omega Secret',
    status,
    total,
    due: '2027-01-01',
    currency: 'Rs.',
    lines: [],
    history: [],
    createdBy: 'owner@x.com',
    createdByRole: 'owner',
    ...(paidAt ? { paid: { at: paidAt, method: 'Bank transfer' } } : {}),
  });
}

seedMoney();
const child = spawn(process.execPath, ['console/server/index.mjs', `--port=${PORT}`, '--no-open'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let key = '';
await new Promise((resolve, reject) => {
  child.stdout.on('data', (event) => {
    const match = /#([a-f0-9]{20,})/.exec(String(event));
    if (match) {
      key = match[1];
      resolve();
    }
  });
  child.on('exit', () => reject(new Error('the Console did not start')));
  setTimeout(() => reject(new Error('the Console start timed out')), 20000);
});
const serverLog = [];
child.stderr.on('data', (event) => serverLog.push(String(event)));

// ---- helpers
const browser = await chromium.launch({ headless: true });
const people = {
  owner: ['owner@x.com', 'owner'],
  admin: ['a@x.com', 'admin'],
  admin2: ['b@x.com', 'admin'],
  late: ['c@x.com', 'admin'], // an admin added after the stores below were brought in
  manager: ['m@x.com', 'manager'],
  member: ['free@x.com', 'member'], // a free account
  p1: ['p1@x.com', 'manager'], // sales partners with stores in the commission month
  p2: ['p2@x.com', 'manager'],
};
const pageErrors = [];
// a signed-in person: a browser page with their identity on every request
async function openAs(who, hash = '', size = { width: 1280, height: 900 }) {
  const [email, role] = people[who];
  const context = await browser.newContext({
    viewport: size,
    extraHTTPHeaders: {
      'x-console-user': email,
      'x-console-role': role,
      'x-console-ip': '10.1.2.3',
    },
  });
  const page = await context.newPage();
  // The made-up stores have no database to ask. Asking would start wrangler once per store, which on a small computer
  // (a CI runner) uses all the processor for half a minute and leaves every screen blank. So a store's status is answered
  // here at once; the tests that need a particular status set their own answer, which takes precedence.
  await page.route(/\/api\/customers\/[a-z0-9-]+(\?.*)?$/, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      json: {
        status: {
          ok: true,
          managed: true,
          active: true,
          daysLeft: 200,
          startedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 200 * 864e5).toISOString(),
          usage: {},
        },
        support: {},
      },
    });
  });
  page.on('pageerror', (error) => pageErrors.push(`${who}: ${error.message}`));
  await page.goto(`${BASE}/#${key}`);
  await page.waitForSelector('#main', { timeout: 15000 });
  if (hash) await page.evaluate((value) => (location.hash = `#/${value}`), hash);
  await page.waitForTimeout(400);
  return page;
}
const callAs = async (who, method, path, body, extra = {}) => {
  const [email, role] = people[who];
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'x-console-key': key,
      'x-console-user': email,
      'x-console-role': role,
      'content-type': 'application/json',
      'x-console-ip': '10.1.2.3',
      ...extra,
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ...data, status: res.status };
};
// an action behind the emailed code: ask, read the code from the email we "sent", and send the same request with it
const callWithCode = async (who, method, path, body) => {
  const from = sentMail.length;
  const first = await callAs(who, method, path, body);
  if (first.code !== 'code_required') return first;
  const mail = await waitMail(people[who][0], /^Your code/, from);
  return callAs(who, method, path, body, {
    'x-confirm-id': first.id,
    'x-confirm-code': /Your code is (\d{6})/.exec(mail.text)[1],
  });
};
const PLAN = {
  months: 6,
  live: true,
  maxProducts: 10,
  maxCategories: 5,
  maxPromotions: 2,
  contract: TERMS,
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = async (page) => (await page.locator('#main').innerText()).replace(/\s+/g, ' ');
const sidebar = async (page) =>
  (await page.locator('nav, aside').first().innerText()).replace(/\s+/g, ' ');
const mailsTo = (to, pattern, from = 0) =>
  sentMail.slice(from).filter((mail) => mail.to === to && pattern.test(mail.subject));
const waitMail = async (to, pattern, from = 0) => {
  for (let tries = 0; tries < 40; tries++) {
    const found = mailsTo(to, pattern, from);
    if (found.length) return found.at(-1);
    await sleep(150);
  }
  throw new Error(`no email to ${to} matching ${pattern}`);
};
const tokenIn = (mail) => /\/sign\/([a-f0-9]{64})/.exec(mail.text)[1];
// open the link from an email in a fresh browser (nobody is signed in there) and sign
async function signFromEmail(mail, name) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${BASE}/sign/${tokenIn(mail)}`);
  await page.waitForSelector('#name', { timeout: 10000 });
  const shown = await page.locator('pre').innerText();
  await page.fill('#name', name);
  await page.getByRole('button', { name: /I agree and sign/ }).click();
  await page.waitForSelector('.good', { timeout: 10000 });
  const result = await page.locator('.good').innerText();
  await context.close();
  return { shown, result };
}
const codeFrom = (mail) => /Your code is (\d{6})/.exec(mail.text)[1];
// close the code box without confirming (nothing happens)
async function cancelCode(page) {
  await page
    .getByTestId('stepup-code')
    .locator('xpath=following::button[normalize-space()="Cancel"][1]')
    .click();
}
async function enterCode(page, code) {
  await page.getByTestId('stepup-code').fill(code);
  await page.getByTestId('stepup-go').click();
}

// ================================================================ the tests
const run = async (name, fn) => {
  state.current = name;
  console.log(`\n${name}`);
  await fn();
};

await run('console-screens', async () => {
  const screens = [
    '',
    'view',
    'workflow',
    'add',
    'setup',
    'caches',
    'billing',
    'contracts',
    'activity',
    'approvals',
    'partners',
    'access',
    'agreements',
  ];
  const page = await openAs('owner');
  for (const screen of screens)
    await step(page, `the owner opens "${screen || 'overview'}" without an error`, async () => {
      // The page may load itself again while the screen opens (that throws inside a plain wait), so look at the
      // screen again and again until it has something to show.
      await page.evaluate((value) => (location.hash = `#/${value}`), screen);
      const until = Date.now() + 60000;
      let shown = '';
      while (Date.now() < until && shown.length <= 20) {
        shown = await text(page).catch(() => '');
        if (shown.length <= 20) await page.waitForTimeout(300);
      }
      ok(shown.length > 20, 'the screen is empty');
      ok(
        !/Not found|Cannot read properties|undefined/.test(shown),
        `the screen shows an error: ${shown.slice(0, 120)}`,
      );
    });
  await step(page, "a store's notices are on its own row, not in a separate block", async () => {
    // show a made-up store that runs an old version and has no address
    const soon = new Date(Date.now() + 5 * 864e5).toISOString();
    await page.route('**/api/customers', (route) =>
      route.fulfill({
        json: {
          version: '9.9.9',
          customers: [
            {
              slug: 'note-demo',
              name: 'Note Demo',
              adminEmail: 'a@b.co',
              live: true,
              needsUpdate: true,
              version: '1.0.0',
              url: '',
            },
          ],
        },
      }),
    );
    await page.route('**/api/customers/note-demo*', (route) =>
      route.fulfill({
        json: {
          status: {
            ok: true,
            managed: true,
            active: true,
            daysLeft: 5,
            startedAt: new Date().toISOString(),
            expiresAt: soon,
            usage: {},
            marketingOpen: 2,
          },
          support: {},
        },
      }),
    );
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
    const row = page.locator('.ledger .lr', { hasText: 'Note Demo' });
    eq(await row.locator('.note:visible').count(), 0, 'the actions stay folded until asked for');
    await row.locator('.attn-btn').click();
    const notes = await row.locator('.note:visible').allInnerTexts();
    ok(
      notes.some((line) => /ends in 5 days/i.test(line)),
      `the ending-soon notice is on the row: ${notes}`,
    );
    ok(
      notes.some((line) => /older version/.test(line)),
      'the update notice is on the row',
    );
    ok(
      notes.some((line) => /2 marketing requests/.test(line)),
      'the marketing requests are on the row',
    );
    eq(await page.locator('.att, .att-i').count(), 0, 'no separate Needs attention block');
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/overview-notices.png` });
    await page.unroute('**/api/customers');
    await page.unroute('**/api/customers/note-demo*');
    await page.reload();
  });
  await step(page, "a store's Marketing tab walks each request through its steps", async () => {
    const pack = {
      summary: 'One Facebook and Instagram campaign sending shoppers to the product page.',
      rules: ['Do not change the budget while it runs.', 'Pause the ads if stock runs out.'],
      campaigns: [
        {
          tool: 'Meta Ads Manager',
          objective: 'Sales',
          placements: 'Facebook feed, Instagram feed and stories',
          dailyBudget: 1000,
          audience: 'Women 22-40 in Lahore, Karachi and Islamabad',
          link: 'https://demo.example/products/silk-night-set',
          cta: 'Shop now',
          ads: [{ headline: 'Sleep in silk', text: 'Soft, cool and delivered in two days.' }],
        },
      ],
    };
    const base = { days: 7, fee: 1500, note: '', created_at: new Date().toISOString() };
    const more = Array.from({ length: 12 }, (_, index) => ({
      ...base,
      id: `old-${index}`,
      status: index % 5 === 0 ? 'running' : 'finished',
      target_name: `Campaign ${index + 1}`,
      platforms: ['facebook'],
      budget: 4000,
      total: 5500,
      invoice_no: `INV-01${index}`,
      results:
        index % 5 === 0
          ? null
          : { spent: 3900, reach: 20000, clicks: 400, orders: 12, revenue: 54000 },
    }));
    const requests = [
      {
        ...base,
        id: 'a',
        status: 'requested',
        target_name: 'Silk night set',
        platforms: ['facebook', 'instagram'],
        budget: 7000,
        total: 8500,
        note: 'Please start before the weekend.',
        pack,
      },
      {
        ...base,
        id: 'b',
        status: 'invoiced',
        target_name: 'Whole store',
        platforms: ['facebook'],
        budget: 5000,
        total: 6500,
        invoice_no: 'INV-0042',
        pack,
      },
      {
        ...base,
        id: 'c',
        status: 'finished',
        target_name: 'Cotton robe',
        platforms: ['instagram', 'tiktok'],
        budget: 6000,
        total: 7500,
        invoice_no: 'INV-0039',
        results: { spent: 5800, reach: 41000, clicks: 960, orders: 31, revenue: 118000 },
      },
      ...more,
    ];
    await page.route('**/api/customers', (route) =>
      route.fulfill({
        json: {
          version: '9.9.9',
          customers: [
            {
              slug: 'mk-demo',
              name: 'Marketing Demo',
              adminEmail: 'a@b.co',
              live: true,
              url: 'https://demo.example',
            },
          ],
        },
      }),
    );
    await page.route('**/api/customers/mk-demo/marketing', (route) =>
      route.fulfill({ json: { requests, needsUpdate: false } }),
    );
    await page.route('**/api/customers/mk-demo', (route) =>
      route.fulfill({
        json: {
          status: {
            ok: true,
            managed: true,
            active: true,
            daysLeft: 200,
            startedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 200 * 864e5).toISOString(),
            usage: {},
          },
          support: {},
        },
      }),
    );
    await page.evaluate(() => (location.hash = '#/store/mk-demo/marketing'));
    await page.reload();
    await page.getByTestId('mk-request').first().waitFor();
    eq(await page.getByTestId('mk-request').count(), 1, 'it opens on what needs the operator');
    ok(await page.getByText('1 needs you now').count(), 'the header says what waits on you');
    await page.getByTestId('mk-tab-all').click();
    eq(await page.getByTestId('mk-request').count(), 10, 'a long list shows ten at a time');
    await page.getByRole('button', { name: /Show 5 more/ }).waitFor();
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/marketing-tab.png`, fullPage: true });
    await page.getByRole('button', { name: /Show 5 more/ }).click();
    eq(await page.getByTestId('mk-request').count(), 15, 'more rows on request');
    await page.getByTestId('mk-tab-todo').click();
    await page.getByTestId('mk-request').first().locator('.mk-open').click();
    await page.getByTestId('mk-detail').waitFor();
    await page.getByTestId('mk-pack').waitFor();
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/marketing-detail.png` });
    // "Open admin": the Console asks for a one-time code and opens the store's admin with it in the address "#" part
    await page.route('**/api/customers/mk-demo/open-admin', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 'c0de'.repeat(12), by: 'Support: owner@x.com' }),
      }),
    );
    await page.keyboard.press('Escape'); // the request's side panel is open
    await page
      .getByTestId('mk-detail')
      .waitFor({ state: 'detached' })
      .catch(() => {});
    await page.evaluate(() => {
      window.open = () => {
        window.__tab = { location: { href: '' }, close() {} };
        return window.__tab;
      };
    });
    await page.getByRole('button', { name: 'Open admin' }).click();
    await page.waitForFunction(() => window.__tab?.location.href, null, { timeout: 8000 });
    const url = await page.evaluate(() => window.__tab.location.href);
    ok(/\/admin\/impersonate#code=c0dec0de/.test(url), `the store opens with the code: ${url}`);
    await page.unroute('**/api/customers/mk-demo/open-admin');
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/console-open-admin.png` });
    await page.unroute('**/api/customers');
    await page.unroute('**/api/customers/mk-demo/marketing');
    await page.unroute('**/api/customers/mk-demo');
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
  });
  await step(
    page,
    'Setup: the WhatsApp price of a credit is saved and the credit is explained',
    async () => {
      await page.evaluate(() => (location.hash = '#/setup'));
      await page.reload();
      await page.getByTestId('wa-setup').waitFor();
      const text = await page.getByTestId('wa-setup').innerText();
      ok(/One credit is one WhatsApp message/.test(text), 'what a credit is');
      ok(/carries over/.test(text), 'says credits carry over');
      ok(
        /order_confirmed/.test(text) && /order_shipped/.test(text),
        'lists the templates to create in Meta',
      );
      await page.getByTestId('wa-setup').locator('input[type=number]').fill('6');
      await page.getByTestId('wa-setup').getByRole('button', { name: 'Save price' }).click();
      await page.getByText('Price saved').waitFor();
      await page.getByTestId('wa-setup').scrollIntoViewIfNeeded();
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/console-whatsapp-setup.png` });
      // delivery reports for the shared number: Meta calls the Console, the Console passes them to the stores
      const relay = page.getByTestId('wa-relay');
      await relay.scrollIntoViewIfNeeded();
      eq(
        await relay.locator('input').first().inputValue(),
        `${BASE}/wa/webhook`,
        'the address for Meta',
      );
      ok(
        /No report received yet/.test(await page.getByTestId('wa-relay-stats').innerText()),
        'nothing yet',
      );
      await relay.locator('input[type=password]').fill('meta-app-secret');
      await relay.locator('input').nth(2).fill('check-word-77');
      await relay.getByRole('button', { name: 'Save' }).click();
      await page.getByText('Delivery report settings saved').waitFor();
      const probe = (query) =>
        page.evaluate(async (path) => {
          const res = await fetch(path);
          return `${res.status}:${await res.text()}`;
        }, `/wa/webhook?${query}`);
      eq(
        await probe('hub.mode=subscribe&hub.verify_token=check-word-77&hub.challenge=4242'),
        '200:4242',
        "Meta's address check is answered",
      );
      ok(
        (await probe('hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1')).startsWith(
          '403',
        ),
        'wrong word refused',
      );
      const unsigned = await page.evaluate(
        async () => (await fetch('/wa/webhook', { method: 'POST', body: '{}' })).status,
      );
      eq(unsigned, 401, 'an unsigned report is refused');
      ok(!(await page.content()).includes('meta-app-secret'), 'the secret is never shown again');
      await relay.scrollIntoViewIfNeeded();
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/console-whatsapp-relay.png` });
    },
  );
  await step(page, "a store's Subscription tab shows WhatsApp credits and adds them", async () => {
    const posted = [];
    await page.route('**/api/customers', (route) =>
      route.fulfill({
        json: {
          version: '9.9.9',
          customers: [
            {
              slug: 'wa-demo',
              name: 'WhatsApp Demo',
              adminEmail: 'a@b.co',
              live: true,
              url: 'https://demo.example',
            },
          ],
        },
      }),
    );
    await page.route('**/api/customers/wa-demo', (route) =>
      route.fulfill({
        json: {
          status: {
            ok: true,
            managed: true,
            active: true,
            daysLeft: 200,
            startedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 200 * 864e5).toISOString(),
            usage: {},
            whatsapp: {
              enabled: true,
              balance: 84,
              carried: 60,
              added: 40,
              used: 16,
              sent: 16,
              month: 'December 2026',
              recent: [
                {
                  kind: 'topup',
                  credits: 40,
                  paid: 240,
                  note: 'Bank transfer 3 Dec',
                  created_at: new Date().toISOString(),
                },
                {
                  kind: 'use',
                  credits: -1,
                  paid: null,
                  note: 'Order confirmed',
                  created_at: new Date().toISOString(),
                },
              ],
            },
          },
          support: {},
        },
      }),
    );
    await page.route('**/api/customers/wa-demo/whatsapp', (route) => {
      posted.push(route.request().postDataJSON());
      route.fulfill({ json: { job: 'wa-job' } });
    });
    await page.route('**/api/jobs/wa-job*', (route) =>
      route.fulfill({
        json: {
          status: 'done',
          title: 'WhatsApp of WhatsApp Demo',
          lines: ['Added 100 WhatsApp credits.'],
          next: 1,
          result: {},
        },
      }),
    );
    // load the page first, so it knows the made-up store; going to the store before that sends it back to the overview
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
    await page.getByText('WhatsApp Demo').first().waitFor({ timeout: 40000 });
    await page.evaluate(() => (location.hash = '#/store/wa-demo/subscription'));
    const row = page.locator('.frow', { hasText: 'WhatsApp messages' });
    await row.waitFor({ timeout: 40000 });
    const summary = await row.innerText();
    ok(/84 credits left/.test(summary), `the row shows the balance: ${summary}`);
    ok(/60 carried over/.test(summary), 'and what carried over');
    ok(/40 added/.test(summary) && /16 used/.test(summary), 'and what was added and used');
    await row.getByRole('button', { name: 'Credits and settings' }).click();
    await page.getByTestId('wa-credits').waitFor();
    ok(
      /84 left/.test(await page.getByTestId('wa-credits').innerText()),
      'the panel shows the balance',
    );
    // Rs 600 at Rs 6 a credit = 100 credits
    await page.getByLabel(/Amount paid/).fill('600');
    eq(
      await page.getByLabel('Credits to add').inputValue(),
      '100',
      'credits are worked out from the amount',
    );
    await page.getByLabel('Note (optional)').fill('Bank transfer 18 Dec');
    await page.waitForTimeout(500); // the panel slides in
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/console-whatsapp-credits.png` });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes('100 credits added'));
    eq(posted.length, 1, 'one request was sent');
    eq(
      JSON.stringify(posted[0]),
      JSON.stringify({ enabled: true, credits: 100, paid: 600, note: 'Bank transfer 18 Dec' }),
      'with the credits, the amount and the note',
    );
    await page.unroute('**/api/customers');
    await page.unroute('**/api/customers/wa-demo');
    await page.unroute('**/api/customers/wa-demo/whatsapp');
    await page.unroute('**/api/jobs/wa-job*');
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
  });
  await step(page, "a store's Subscription tab turns Appointments on and off", async () => {
    const posted = [];
    let enabled = false;
    await page.route('**/api/customers', (route) =>
      route.fulfill({
        json: {
          version: '9.9.9',
          customers: [
            {
              slug: 'salon-demo',
              name: 'Salon Demo',
              adminEmail: 'a@b.co',
              live: true,
              url: 'https://demo.example',
            },
          ],
        },
      }),
    );
    await page.route('**/api/customers/salon-demo', (route) =>
      route.fulfill({
        json: {
          status: {
            ok: true,
            managed: true,
            active: true,
            daysLeft: 200,
            startedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 200 * 864e5).toISOString(),
            usage: {},
            appointments: { enabled },
          },
          support: {},
        },
      }),
    );
    await page.route('**/api/customers/salon-demo/appointments', (route) => {
      posted.push(route.request().postDataJSON());
      enabled = !!route.request().postDataJSON().enabled;
      route.fulfill({ json: { job: 'appt-job' } });
    });
    await page.route('**/api/jobs/appt-job*', (route) =>
      route.fulfill({
        json: {
          status: 'done',
          title: 'Appointments of Salon Demo',
          lines: ['Appointments are on.'],
          next: 1,
          result: {},
        },
      }),
    );
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
    await page.getByText('Salon Demo').first().waitFor({ timeout: 40000 });
    await page.evaluate(() => (location.hash = '#/store/salon-demo/subscription'));
    const row = page.locator('.frow', { hasText: 'Appointments' });
    await row.waitFor({ timeout: 40000 });
    ok(/Off\./.test(await row.innerText()), `it starts off: ${await row.innerText()}`);
    await row.getByRole('button', { name: 'Turn on appointments' }).click();
    await page.getByLabel('This store takes appointments').waitFor();
    ok(
      !(await page.getByLabel('This store takes appointments').isChecked()),
      'the box starts unticked',
    );
    await page.getByLabel('This store takes appointments').check();
    await page.waitForTimeout(500); // the panel slides in
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/console-appointments.png` });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes('Appointments saved'));
    eq(JSON.stringify(posted[0]), JSON.stringify({ enabled: true }), 'the switch is sent');
    // and off again
    await row.getByRole('button', { name: 'Change appointments' }).waitFor({ timeout: 20000 });
    await row.getByRole('button', { name: 'Change appointments' }).click();
    await page.getByLabel('This store takes appointments').uncheck();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForFunction(() => document.body.innerText.includes('Appointments saved'));
    eq(JSON.stringify(posted[1]), JSON.stringify({ enabled: false }), 'and switched off');
    await page.unroute('**/api/customers');
    await page.unroute('**/api/customers/salon-demo');
    await page.unroute('**/api/customers/salon-demo/appointments');
    await page.unroute('**/api/jobs/appt-job*');
    await page.evaluate(() => (location.hash = '#/'));
    await page.reload();
  });
  await step(page, 'the sidebar lists the owner screens', async () => {
    await page.waitForSelector('#nav >> text=Sign-ups');
    const side = await sidebar(page);
    for (const label of [
      'Overview',
      'Add a store',
      'Setup',
      'Caches',
      'Contracts',
      'Billing',
      'People',
      'Access',
    ])
      ok(side.includes(label), `the sidebar has no "${label}"`);
  });
  await page.context().close();
});

await run('console-roles', async () => {
  const manager = await openAs('manager');
  await step(manager, 'a sales partner does not see the owner-only screens', async () => {
    const side = await sidebar(manager);
    for (const label of ['Setup', 'Caches', 'People', 'Access'])
      ok(!side.includes(label), `a sales partner sees "${label}"`);
    ok(side.includes('Contracts') && side.includes('Overview'), 'the partner misses Contracts');
  });
  await step(manager, 'a sales partner sees only their own store', async () => {
    await manager.evaluate(() => (location.hash = '#/'));
    await manager.waitForTimeout(600);
    const shown = await text(manager);
    ok(shown.includes('Acme Traders'), 'their store is missing');
    ok(!shown.includes('Beta Mart'), "another partner's store is shown");
  });
  await step(manager, 'the API refuses a sales partner the caches and the setup', async () => {
    eq((await callAs('manager', 'GET', '/api/cache')).status, 403, 'caches');
    eq((await callAs('manager', 'GET', '/api/setup')).status, 403, 'setup');
  });
  await manager.context().close();
  const admin = await openAs('admin', 'caches');
  await step(admin, 'an admin can open the caches', async () => {
    ok((await text(admin)).includes('The Console’s own memory'), 'the caches screen did not open');
  });
  await admin.context().close();
});

await run('console-agreement', async () => {
  const before = sentMail.length;
  await callAs('owner', 'POST', '/api/team/add', { email: 'n@x.com' });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    extraHTTPHeaders: {
      'x-console-user': 'n@x.com',
      'x-console-role': 'manager',
      'x-console-ip': '10.1.2.3',
    },
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/#${key}`);
  await step(
    page,
    'a new sales partner is shown the agreement instead of the Console',
    async () => {
      await page.waitForSelector('[data-testid=consent-email]', { timeout: 15000 });
      ok(
        !(await page.locator('body').innerText()).includes('Overview'),
        'the Console is open without the agreement',
      );
    },
  );
  const mail = await waitMail('n@x.com', /Please sign/, before);
  await step(page, 'the agreement was emailed with a link', async () => {
    ok(/\/sign\/[a-f0-9]{64}/.test(mail.text), 'no link in the email');
  });
  await step(page, 'asking for the email again within 6 hours is refused on screen', async () => {
    await page.getByTestId('consent-email').click();
    await page.waitForTimeout(500);
    ok(
      /can be sent again after/.test(await page.locator('body').innerText()),
      'no waiting message',
    );
  });
  await step(page, 'signing from the email opens the Console', async () => {
    await signFromEmail(mail, 'Nadia Khan');
    await page.getByTestId('consent-check').click();
    await page.waitForSelector('text=Overview', { timeout: 10000 });
  });
  await step(page, 'signing emails the partner their sign-in details', async () => {
    const login = await waitMail(
      'n@x.com',
      /Your sign-in to the eStore Operations Console/,
      before,
    );
    ok(/Password:\s+\S{10,}/.test(login.text), 'no password in the sign-in email');
    ok(/Email:\s+n@x\.com/.test(login.text), 'no email address in the sign-in email');
    ok(!/owner/i.test(login.text), 'the sign-in email mentions the owner role');
  });
  await context.close();
});

const snap = async (page, file) => {
  if (!process.env.E2E_SHOTS) return;
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${file}.png`, fullPage: true });
};

await run('console-contracts', async () => {
  // the owner makes the contract for acme: the sales partner and both admins must sign
  const before = sentMail.length;
  eq(
    (await callAs('owner', 'POST', '/api/contracts/acme/create', { terms: TERMS })).status,
    200,
    'contract made',
  );
  const adminMail = await waitMail('a@x.com', /Contract: Acme/, before);
  const page = await openAs('admin', 'contracts');
  await step(page, 'the list shows the contract waiting for the admin', async () => {
    const shown = await text(page);
    ok(shown.includes('Acme Traders') && /Waiting for you/.test(shown), shown.slice(0, 200));
    ok(/Read and sign/.test(shown), 'the admin is not offered "Read and sign"');
    await snap(page, 'contracts-list');
  });
  await step(page, 'the panel lists everyone who must sign, with who is pending', async () => {
    await page
      .getByRole('button', { name: /Read and sign/ })
      .first()
      .click();
    await page.waitForSelector('text=0 of 3 signed', { timeout: 8000 });
    const panel = await page.locator('dialog[open]').innerText();
    ok(
      /a@x\.com/.test(panel) && /b@x\.com/.test(panel) && /m@x\.com/.test(panel),
      'someone is not listed',
    );
  });
  await step(page, '"Email me" is offered while the admin has not signed', async () => {
    ok(await page.getByTestId('email-sign').isVisible(), 'no Email me button');
  });
  await step(page, 'the 6 hour wait: the email just sent cannot be sent again', async () => {
    ok(await page.getByTestId('email-sign').isDisabled(), 'Email me is not disabled after sending');
    const panel = await page.locator('dialog[open]').innerText();
    ok(/again after/.test(panel), 'the panel does not say when it can be sent again');
    const again = await callAs('admin', 'POST', '/api/contracts/acme/send', { all: true });
    eq(again.status, 400, 'the server sent it again');
    ok(/can be sent again after/.test(again.error), again.error);
  });
  await step(page, 'an admin can email a pending person who has not been emailed', async () => {
    const before2 = sentMail.length;
    await callAs('admin', 'POST', '/api/contracts/acme/send', { to: 'b@x.com' }); // b was emailed when the contract was made
    eq(
      mailsTo('b@x.com', /Contract: Acme/, before2).length,
      0,
      'b was emailed twice within 6 hours',
    );
  });
  // sign from the email
  const signed = await signFromEmail(adminMail, 'Ann Admin');
  await step(page, 'the signing page showed the contract and thanked the signer', async () => {
    ok(/Acme Traders/.test(signed.shown) && /Thank you/.test(signed.result), signed.result);
  });
  await step(
    page,
    'the signed copy is formatted and shows who has signed and who is pending',
    async () => {
      const copy = await waitMail('a@x.com', /^Signed: /, before);
      ok(/<table/.test(copy.html), 'the copy has no table');
      ok(/1 of 3 have signed/.test(copy.text), copy.text.slice(0, 400));
      ok(
        /\[waiting\]/.test(copy.text) && /\[signed\]/.test(copy.text),
        'the copy does not list pending and signed',
      );
      const ours = await waitMail('billing@acme.test', /signed: Contract/, before);
      ok(/Ann Admin/.test(ours.subject), 'we did not get a copy');
    },
  );
  await step(
    page,
    'after signing, the open panel updates by itself: no "Email me", still shows who is pending',
    async () => {
      await page.bringToFront();
      await page.waitForSelector('text=1 of 3 signed', { timeout: 25000 });
      ok(
        !(await page
          .getByTestId('email-sign')
          .isVisible()
          .catch(() => false)),
        'Email me is still shown',
      );
      ok(
        /You signed this/.test(await page.locator('dialog[open]').innerText()),
        'no "you signed" line',
      );
      ok(
        await page.getByTestId('email-sign-all').isVisible(),
        'an admin cannot email the pending ones',
      );
    },
  );
  await step(page, 'the list now says "Read only" for the admin who signed', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => (location.hash = '#/contracts'));
    await page.reload();
    await page.waitForSelector('main >> text=Acme Traders');
    const shown = await text(page);
    ok(/Read only/.test(shown) && !/Read and sign/.test(shown), shown.slice(0, 250));
  });
  await page.context().close();
});

await run('console-contract-details', async () => {
  // a store with no contract yet: the admin fills in the details form (a side panel) and makes the contract
  const missing = (await callAs('admin', 'GET', '/api/contracts')).missing || [];
  ok(missing.length > 0, 'every store already has a contract');
  const { slug, name } = missing[0];
  const shot = async (page, file) => {
    if (process.env.E2E_SHOTS) {
      await page.setViewportSize({ width: 1280, height: 1500 }); // tall, so the whole panel is in the picture
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/${file}.png` });
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  };
  const page = await openAs('admin', 'contracts');
  const type = async (id, value) => page.getByTestId(id).fill(String(value));
  await step(
    page,
    'making a contract opens the details form as a side panel, not a window',
    async () => {
      await page.getByTestId(`make-contract-${slug}`).click();
      await page.waitForSelector('[data-testid=cd-ownerName]', { timeout: 10000 });
      ok(
        await page.locator('dialog.side[open], dialog[open].side, dialog[open]').count(),
        'no panel',
      );
      ok(
        /Rs\. 0 per month/.test(await page.getByTestId('cd-summary').innerText()),
        'starts at zero',
      );
    },
  );
  await step(
    page,
    'the monthly charge is worked out as the rate and quantities are typed',
    async () => {
      await type('cd-rate-0', 5000);
      await page.getByTestId('cd-add-item').click();
      await type('cd-item-1', 'Extra cashiers');
      await type('cd-rate-1', 500);
      await type('cd-qty-1', 3);
      await type('cd-commission', 3);
      await type('cd-trialDays', 14);
      await type('cd-startDate', '2026-12-06');
      const shown = await page.getByTestId('cd-summary').innerText();
      ok(/Rs\. 6,500 per month/.test(shown), shown);
      ok(
        /3 × Rs\. 500 = Rs\. 1,500/.test(await page.getByTestId('cd-breakdown').innerText()),
        'no breakdown of the total',
      );
      ok(/Plus 3% of the store's sales/.test(shown) && /Trial until 2026-12-20/.test(shown), shown);
      ok(/No end date/.test(shown), shown);
    },
  );
  await step(page, 'the fields format and limit what is typed', async () => {
    await type('cd-ownerPhone', '03001234567');
    eq(await page.getByTestId('cd-ownerPhone').inputValue(), '0300 1234567', 'phone not formatted');
    await type('cd-ownerPhone', '+923001234567');
    eq(
      await page.getByTestId('cd-ownerPhone').inputValue(),
      '+92 300 1234567',
      'country code form',
    );
    await type('cd-ownerId', 'ab3520112345671');
    eq(await page.getByTestId('cd-ownerId').inputValue(), '3520112345671', 'letters in the CNIC');
    await type('cd-qty-1', 'a3x');
    eq(await page.getByTestId('cd-qty-1').inputValue(), '3', 'letters in the quantity');
    await type('cd-rate-1', '12.3456');
    eq(await page.getByTestId('cd-rate-1').inputValue(), '12.34', 'more than 2 decimals');
    await type('cd-rate-1', 500);
    await type('cd-commission', 150);
    eq(await page.getByTestId('cd-commission').inputValue(), '100', 'commission above 100');
    await type('cd-commission', 3);
    await type('cd-trialDays', 999);
    eq(await page.getByTestId('cd-trialDays').inputValue(), '365', 'trial above 365 days');
    await type('cd-trialDays', 14);
    for (const [id, max] of [
      ['cd-ownerName', 80],
      ['cd-ownerAddress', 200],
      ['cd-ownerId', 15],
    ])
      eq(await page.getByTestId(id).getAttribute('maxlength'), String(max), `${id} has no limit`);
    for (let index = 0; index < 12; index += 1) await page.getByTestId('cd-add-item').click();
    await page.waitForSelector('text=at most');
    eq(await page.locator('[data-testid^=cd-item-]').count(), 12, 'more than 12 items');
    for (let index = 11; index >= 2; index -= 1)
      await page.getByRole('button', { name: `Remove item ${index + 1}` }).click();
  });
  await step(page, 'a missing detail keeps the panel open and says what is wrong', async () => {
    await page.getByTestId('cd-save').click();
    await page.waitForSelector('text=That did not work');
    ok(
      /name/i.test(await page.locator('.notice.bad').innerText()),
      'the message does not name the problem',
    );
    await page.getByRole('button', { name: 'OK' }).click();
    ok(await page.getByTestId('cd-ownerName').isVisible(), 'the panel closed and lost the typing');
    eq(await page.getByTestId('cd-rate-0').inputValue(), '5000', 'the typing was lost');
  });
  await step(
    page,
    'with everything filled in the contract is made and carries the figures',
    async () => {
      await type('cd-ownerName', 'Ali Raza');
      await type('cd-ownerPhone', '03001234567');
      await type('cd-ownerId', '3520112345671');
      await type('cd-ownerAddress', '12 Mall Road, Lahore');
      await shot(page, 'contract-details-form');
      const made = page.waitForResponse((reply) =>
        reply.url().includes(`/api/contracts/${slug}/create`),
      );
      await page.getByTestId('cd-save').click();
      eq((await made).status(), 200, 'create failed');
      const { contract } = await callAs('admin', 'GET', `/api/contracts/${slug}`);
      eq(contract.terms.monthly, 6500, 'monthly charge');
      eq(contract.terms.owner.id, '35201-1234567-1', 'CNIC');
      eq(contract.terms.chargesFrom, '2026-12-20', 'first charge');
      for (const piece of [
        'Ali Raza',
        'Rs. 6,500 per month',
        '3 × Rs. 500 = Rs. 1,500',
        '3%',
        'ending on 2026-12-20',
        'no fixed end date',
      ])
        ok(contract.text.includes(piece), `the contract text does not say "${piece}"`);
    },
  );
  await step(page, 'the contract opens with the details written in it', async () => {
    await page.evaluate(() => (location.hash = '#/contracts'));
    await page.reload();
    await page.locator('[data-testid=contract-row]', { hasText: name }).first().click();
    await page.waitForSelector('text=Rs. 6,500 per month', { timeout: 10000 });
    await shot(page, 'contract-with-details');
  });
  await step(page, 'the server refuses a bad form and accepts a good one', async () => {
    const bad = await callAs('admin', 'POST', '/api/contracts/check-terms', {
      ...TERMS,
      commission: 500,
    });
    eq(bad.status, 400, 'a commission of 500% was accepted');
    const good = await callAs('admin', 'POST', '/api/contracts/check-terms', TERMS);
    eq(good.status, 200, 'the sample details were refused');
  });
  await page.context().close();
  const wizardPage = await openAs('admin', 'add');
  await step(
    wizardPage,
    'the Add a store wizard asks for the contract details before it sets the store up',
    async () => {
      await wizardPage.evaluate(() => (location.hash = '#/add'));
      await wizardPage.getByPlaceholder('e.g. Acme Traders').fill('Wizard Wares');
      await wizardPage.getByPlaceholder('owner@acme.pk').fill('w@x.com');
      await wizardPage.getByRole('button', { name: 'Continue' }).click();
      // walk to the limits step, give them, and carry on to the last step
      for (let count = 0; count < 3; count++)
        await wizardPage.getByRole('button', { name: 'Continue' }).click();
      await wizardPage.getByTestId('limit-maxProducts').fill('10');
      await wizardPage.getByTestId('limit-maxCategories').fill('5');
      await wizardPage.getByTestId('limit-maxPromotions').fill('2');
      for (let count = 0; count < 3; count++)
        await wizardPage.getByRole('button', { name: 'Continue' }).click();
      await wizardPage.getByRole('button', { name: 'Set up this store' }).click();
      await wizardPage.waitForSelector('text=Fill in the contract details first');
      await wizardPage.getByTestId('wizard-contract-details').click();
      await wizardPage.getByTestId('cd-ownerName').fill(String('Wasim Wares'));
      await wizardPage.getByTestId('cd-ownerPhone').fill(String('0321 7654321'));
      await wizardPage.getByTestId('cd-ownerId').fill(String('1234567'));
      await wizardPage.getByTestId('cd-ownerAddress').fill(String('5 Canal Road, Faisalabad'));
      await wizardPage.getByTestId('cd-rate-0').fill(String(2500));
      await wizardPage.getByTestId('cd-save').click();
      await wizardPage.waitForSelector('text=Contract details are filled in (Wasim Wares)');
      ok(
        /Wasim Wares, 0% commission/.test(await wizardPage.locator('.summary').innerText()),
        'the summary has no contract line',
      );
      await shot(wizardPage, 'wizard-contract-details');
    },
  );
  await wizardPage.context().close();
});

await run('console-add-store-modules', async () => {
  // every switch the store page has is also offered when the store is created
  const page = await openAs('admin', 'add');
  await step(
    page,
    'the Modules step offers every module, and the summary lists what is ticked',
    async () => {
      await page.evaluate(() => (location.hash = '#/add'));
      await page.getByPlaceholder('e.g. Acme Traders').fill('Modules Mart');
      await page.getByPlaceholder('owner@acme.pk').fill('mm@x.com');
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByRole('button', { name: 'Continue' }).click();
      for (const field of ['appointments', 'slots', 'team', 'inbox', 'whatsapp'])
        await page.getByTestId(`mod-${field}`).waitFor();
      for (const field of ['appointments', 'slots', 'team', 'inbox', 'whatsapp'])
        await page.getByTestId(`mod-${field}`).check();
      await snap(page, 'wizard-modules');
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.getByTestId('limit-maxStaff').fill('4');
      for (let count = 0; count < 3; count++)
        await page.getByRole('button', { name: 'Continue' }).click();
      const summary = await page.locator('.summary').innerText();
      for (const word of [
        'Appointments',
        'Time slots',
        'Team (4 staff)',
        'Messages',
        'WhatsApp messages',
      ])
        ok(summary.includes(word), `the summary does not mention ${word}`);
    },
  );
  await page.context().close();
});

await run('console-add-store', async () => {
  // an admin asks for a store: nothing is built until the contract is signed
  const admin = await openAs('admin', 'contracts');
  const before = sentMail.length;
  const asked = await callWithCode('admin', 'POST', '/api/onboard', {
    name: 'Omega Outlet',
    adminEmail: 'o@x.com',
    adminName: 'Omar',
    ...PLAN,
  });
  await step(admin, 'adding a store waits for its contract', async () => {
    ok(asked.waiting === true && !asked.job, JSON.stringify(asked).slice(0, 200));
  });
  const mail = await waitMail('a@x.com', /Contract: Omega Outlet/, before);
  await step(admin, 'a waiting store can be withdrawn from its contract screen', async () => {
    await admin.evaluate(() => (location.hash = '#/contracts'));
    await admin.waitForSelector('text=Omega Outlet');
    await admin
      .locator('[data-testid=contract-row]', { hasText: 'Omega Outlet' })
      .getByRole('button')
      .click();
    await admin.waitForSelector('[data-testid=cancel-setup]');
    await admin.getByTestId('cancel-setup').click();
    await admin.getByRole('button', { name: 'Withdraw', exact: true }).click();
    await admin.waitForTimeout(800);
    eq(
      (await callAs('admin', 'GET', '/api/contracts/omega-outlet')).status,
      400,
      'the contract is still there',
    );
  });
  await step(admin, 'a request that is signed starts the set-up by itself', async () => {
    const second = await callWithCode('admin', 'POST', '/api/onboard', {
      name: 'Sigma Store',
      adminEmail: 's@x.com',
      adminName: 'Sam',
      ...PLAN,
    });
    ok(second.waiting === true, JSON.stringify(second).slice(0, 160));
    const sigmaMail = await waitMail('a@x.com', /Contract: Sigma Store/, before);
    await signFromEmail(sigmaMail, 'Ann Admin');
    // a@x.com is not the only signer of this contract (b@x.com is the other admin): sign for them too
    const bMail = await waitMail('b@x.com', /Contract: Sigma Store/, before);
    await signFromEmail(bMail, 'Bob Admin');
    await sleep(600);
    const jobs = (await callAs('admin', 'GET', '/api/jobs')).jobs || [];
    ok(
      jobs.some((job) => /Set up Sigma Store/.test(job.title)),
      `no set-up task: ${jobs.map((job) => job.title).join(', ')}`,
    );
  });
  void mail;
  await admin.context().close();
});

await run('console-store-workflow', async () => {
  // a sales partner asks for a store; the flow chart follows it from the request to the contract
  const manager = await openAs('manager', 'approvals');
  const asked = await callWithCode('manager', 'POST', '/api/onboard', {
    name: 'Zeta Boutique',
    adminEmail: 'z@x.com',
    adminName: 'Zara',
    ...PLAN,
  });
  const id = asked.approval?.id;
  await step(manager, 'a sales partner’s new store becomes a request for the admins', async () => {
    ok(asked.needsApproval === true && id, JSON.stringify(asked).slice(0, 200));
  });
  const flowOf = async (page, expected) => {
    await page.reload();
    await page.waitForSelector(`[data-testid=flow-${id}]`, { timeout: 15000 });
    await page.getByTestId(`flow-${id}`).click();
    await page.waitForSelector('[data-testid=flow-chart]', { timeout: 10000 });
    const states = {};
    for (const key of ['requested', 'approval', 'contract', 'setup', 'live'])
      states[key] = await page.getByTestId(`flow-${key}`).getAttribute('data-state');
    const chart = await page.getByTestId('flow-chart').innerText();
    for (const [key, value] of Object.entries(expected))
      if (key !== 'text') eq(states[key], value, `the "${key}" box`);
    for (const piece of expected.text || [])
      ok(chart.includes(piece), `the chart lacks "${piece}": ${chart.slice(0, 300)}`);
    await page.getByRole('button', { name: 'Close' }).click();
    await page.waitForSelector('[data-testid=flow-chart]', { state: 'hidden', timeout: 5000 });
  };
  await step(manager, 'the flow chart shows the request waiting for the admins', async () => {
    await flowOf(manager, {
      requested: 'done',
      approval: 'now',
      contract: 'todo',
      setup: 'todo',
      live: 'todo',
      text: ['Zeta Boutique', 'a@x.com', 'b@x.com'],
    });
  });
  const before = sentMail.length;
  await callAs('admin', 'POST', `/api/approvals/${id}/vote`, { vote: 'approve' });
  await callAs('admin2', 'POST', `/api/approvals/${id}/vote`, { vote: 'approve' });
  const partnerMail = await waitMail('m@x.com', /Contract: Zeta Boutique/, before);
  const admin = await openAs('admin', 'approvals');
  await step(
    admin,
    'an admin opens the workflow from the Approvals list: approved, contract waiting for signatures',
    async () => {
      await flowOf(admin, {
        approval: 'done',
        contract: 'now',
        setup: 'todo',
        live: 'todo',
        text: ['0 of 3 signed', 'm@x.com'],
      });
    },
  );
  await signFromEmail(partnerMail, 'Sara Khan');
  await step(
    admin,
    'after one signature the chart says 1 of 3 and lists who is still pending',
    async () => {
      await flowOf(admin, { contract: 'now', text: ['1 of 3 signed', 'emailed'] });
    },
  );
  await step(admin, 'a rejected request stops the chart at the approval', async () => {
    const second = await callWithCode('manager', 'POST', '/api/onboard', {
      name: 'Theta Shop',
      adminEmail: 't@x.com',
      adminName: 'Tia',
      ...PLAN,
    });
    await callAs('admin', 'POST', `/api/approvals/${second.approval.id}/vote`, {
      vote: 'reject',
      note: 'Not now',
    });
    const chart = await callAs('admin', 'GET', `/api/approvals/${second.approval.id}/workflow`);
    eq(chart.boxes.find((one) => one.id === 'approval').state, 'bad', 'approval box');
    eq(chart.boxes.find((one) => one.id === 'contract').state, 'todo', 'contract box');
  });
  await step(admin, 'only requests for a new store have a workflow', async () => {
    const other = await callAs('manager', 'POST', '/api/customers/acme/limits', {
      maxProducts: 60,
    });
    const out = await callAs(
      'admin',
      'GET',
      `/api/approvals/${other.approval?.id || '0'}/workflow`,
    );
    ok(out.status === 400, 'an update request has a workflow');
  });
  await admin.context().close();
  await manager.context().close();
});

await run('console-handover', async () => {
  const states = async (page) => {
    await page.waitForSelector('[data-testid=flow-chart]', { timeout: 10000 });
    const found = {};
    for (const key of ['proposed', 'outgoing', 'incoming', 'admins', 'handed'])
      found[key] = await page
        .getByTestId(`flow-${key}`)
        .getAttribute('data-state')
        .catch(() => null);
    return { found, chart: await page.getByTestId('flow-chart').innerText() };
  };
  const close = async (page) => {
    await page.getByRole('button', { name: 'Close' }).click();
    await page.waitForSelector('[data-testid=flow-chart]', { state: 'hidden', timeout: 5000 });
  };
  const openContract = async (page, store) => {
    await page.evaluate(() => (location.hash = '#/contracts'));
    await page.reload();
    await page
      .locator('[data-testid=contract-row]', { hasText: store })
      .getByRole('button', { name: /Read and sign|Read only/ })
      .click();
    await page.waitForSelector('[data-testid=handover-box]', { timeout: 10000 });
  };

  // ---- 1. the partner giving the store up is still in the system: they sign from their own email
  eq(
    (await callAs('owner', 'POST', '/api/contracts/delta/create', { terms: TERMS })).status,
    200,
    'contract for delta',
  );
  const admin = await openAs('admin', 'contracts');
  await step(admin, 'a handover is proposed for a store whose partner is still here', async () => {
    const out = await callAs('admin', 'POST', '/api/contracts/delta/handover', {
      to: 'n@x.com',
      note: 'Sara is moving to another region',
    });
    eq(out.status, 200, JSON.stringify(out).slice(0, 200));
  });
  await step(
    admin,
    'the flow chart waits for the partner giving up, the partner taking over and the admins',
    async () => {
      await openContract(admin, 'Delta Goods');
      await admin.getByTestId('handover-flow').click();
      const { found, chart } = await states(admin);
      eq(found.proposed, 'done', 'proposed');
      eq(found.outgoing, 'now', 'outgoing');
      eq(found.incoming, 'now', 'incoming');
      eq(found.admins, 'now', 'admins');
      eq(found.handed, 'todo', 'handed');
      ok(
        /m@x\.com/.test(chart) && /n@x\.com/.test(chart) && /signs from the email/.test(chart),
        chart.slice(0, 300),
      );
      await close(admin);
    },
  );
  const mailFrom = sentMail.length;
  await sleep(300);
  await step(admin, 'each signature from the email moves its box to done', async () => {
    const outgoingMail = mailsTo('m@x.com', /Change of sales partner: Delta/).at(-1);
    const incomingMail = mailsTo('n@x.com', /Change of sales partner: Delta/).at(-1);
    ok(outgoingMail && incomingMail, 'the partners were not emailed the handover');
    await signFromEmail(outgoingMail, 'Sara Khan');
    await admin.reload();
    await openContract(admin, 'Delta Goods');
    await admin.getByTestId('handover-flow').click();
    let result = await states(admin);
    eq(result.found.outgoing, 'done', 'outgoing after signing');
    eq(result.found.incoming, 'now', 'incoming still waiting');
    await close(admin);
    await signFromEmail(incomingMail, 'Nadia Khan');
    void mailFrom;
    result = null;
  });
  await step(
    admin,
    'when the admins sign too, the store changes hands and the finished handover keeps its chart',
    async () => {
      for (const email of ['a@x.com', 'b@x.com']) {
        const mail = mailsTo(email, /Change of sales partner: Delta/).at(-1);
        ok(mail, `no handover email to ${email}`);
        await signFromEmail(mail, email === 'a@x.com' ? 'Ann Admin' : 'Bob Admin');
      }
      await sleep(500);
      await admin.reload();
      await admin
        .locator('[data-testid=contract-row]', { hasText: 'Delta Goods' })
        .getByRole('button', { name: /Read and sign|Read only/ })
        .click();
      await admin.waitForSelector('[data-testid=handover-flow-0]', { timeout: 10000 });
      await admin.getByTestId('handover-flow-0').click();
      const { found, chart } = await states(admin);
      ok(
        Object.values(found).every((value) => value === 'done'),
        JSON.stringify(found),
      );
      ok(/n@x\.com is now the sales partner/.test(chart), chart.slice(-200));
      await close(admin);
    },
  );

  // ---- 2. the partner giving the store up has left: an admin attaches the email in which they agree
  await callAs('owner', 'POST', '/api/team/add', { email: 'p@x.com' });
  eq(
    (await callAs('owner', 'POST', '/api/contracts/gamma/create', { terms: TERMS })).status,
    200,
    'contract for gamma',
  );
  await callAs('owner', 'POST', '/api/team/remove', { email: 'p@x.com' });
  await step(
    admin,
    'a handover for a partner who has left says an admin must attach their email',
    async () => {
      const out = await callAs('admin', 'POST', '/api/contracts/gamma/handover', { to: 'n@x.com' });
      eq(out.status, 200, JSON.stringify(out).slice(0, 200));
      await openContract(admin, 'Gamma Shop');
      await admin.getByTestId('handover-flow').click();
      const { found, chart } = await states(admin);
      eq(found.outgoing, 'now', 'outgoing');
      ok(/has left/.test(chart) && /attaches the email/.test(chart), chart.slice(0, 300));
      await close(admin);
    },
  );
  await step(
    admin,
    'attaching their email marks that box done, with who attached it and the date',
    async () => {
      const out = await callAs('admin', 'POST', '/api/contracts/gamma/handover-proof', {
        text: 'From: p@x.com\nDate: 2026-11-28\nSubject: Re: change of sales partner\n\nI agree to hand over Gamma Shop to n@x.com.',
        receivedOn: '2026-11-28',
        fileName: 'agree.eml',
      });
      eq(out.status, 200, JSON.stringify(out).slice(0, 200));
      await admin.reload();
      await openContract(admin, 'Gamma Shop');
      await admin.getByTestId('handover-flow').click();
      const { found, chart } = await states(admin);
      eq(found.outgoing, 'done', 'outgoing');
      ok(/agreed by email dated 2026-11-28, attached by \S+/.test(chart), chart.slice(0, 400));
      eq(found.incoming, 'now', 'incoming');
      await close(admin);
    },
  );
  await step(
    admin,
    'the sales partner cannot open the chart of a store that is not theirs',
    async () => {
      eq(
        (await callAs('manager', 'GET', '/api/contracts/gamma/handover-workflow')).status,
        400,
        'partner',
      );
    },
  );
  await admin.context().close();
});

await run('console-admin-circle', async () => {
  // Circle Shop was brought in by admin a@x.com when a@x.com and b@x.com were the admins; c@x.com joins later
  const slugOf = async (who) =>
    ((await callAs(who, 'GET', '/api/customers')).customers || []).map((item) => item.slug);
  eq(
    (await callAs('owner', 'POST', '/api/team/add', { email: 'c@x.com', role: 'admin' })).status,
    200,
    'add admin',
  );
  const invoice = await callAs('admin', 'POST', '/api/billing/invoices', {
    slug: 'circle-shop',
    amount: 5000,
    description: 'Hosting',
    billToEmail: 's@x.com',
  });
  const late = await openAs('late', 'contracts');

  await step(
    late,
    'an admin added later does not see the store, its contract or its invoice',
    async () => {
      ok(!(await slugOf('late')).includes('circle-shop'), 'late admin sees the store');
      ok((await slugOf('admin')).includes('circle-shop'), 'the admin it belongs to lost it');
      ok((await slugOf('admin2')).includes('circle-shop'), 'the other admin of that time lost it');
      ok((await slugOf('owner')).includes('circle-shop'), 'the owner lost it');
      const contracts = (await callAs('late', 'GET', '/api/contracts')).contracts || [];
      ok(!contracts.some((item) => item.slug === 'circle-shop'), 'the contract is listed');
      const billing = await callAs('late', 'GET', '/api/billing');
      ok(
        !(billing.invoices || []).some((item) => item.slug === 'circle-shop'),
        'the invoice is listed',
      );
      ok(
        (await callAs('admin', 'GET', '/api/billing')).invoices.some(
          (item) => item.slug === 'circle-shop',
        ),
        'the admin cannot see their invoice',
      );
      eq(
        (
          await callAs('late', 'POST', '/api/billing/invoices', {
            slug: 'circle-shop',
            amount: 1,
            description: 'x',
            billToEmail: 's@x.com',
          })
        ).status,
        400,
        'invoice for a store they cannot see',
      );
      ok(
        (await callAs('late', 'GET', `/api/billing/invoices/${invoice.invoice.id}/doc`)).status >=
          400,
        'the invoice document opens',
      );
      await late.reload();
      ok(
        !(await late.locator('body').innerText()).includes('Circle Shop'),
        'the page shows the store',
      );
    },
  );

  await step(late, 'only the admin the store belongs to can invite another admin', async () => {
    const body = { slug: 'circle-shop', to: 'c@x.com' };
    eq((await callAs('late', 'POST', '/api/invites', body)).status, 403, 'late admin');
    eq(
      (await callAs('admin2', 'POST', '/api/invites', body)).status,
      403,
      'other admin of that time',
    );
    eq(
      (await callAs('admin', 'POST', '/api/invites', { slug: 'circle-shop', to: 'm@x.com' }))
        .status,
      400,
      'a sales partner',
    );
    eq(
      (await callAs('admin', 'POST', '/api/invites', { slug: 'circle-shop', to: 'b@x.com' }))
        .status,
      400,
      'already has it',
    );
    eq((await callAs('admin', 'POST', '/api/invites', body)).status, 200, 'invite');
    eq((await callAs('admin', 'POST', '/api/invites', body)).status, 400, 'invited twice');
  });

  await step(late, 'an invitation can be declined, and the store stays hidden', async () => {
    const [invite] = (await callAs('late', 'GET', '/api/invites')).received;
    ok(invite && invite.slug === 'circle-shop', 'no invitation for the late admin');
    eq(
      (await callAs('admin2', 'POST', `/api/invites/${invite.id}/accept`)).status,
      403,
      'someone else accepts',
    );
    eq((await callAs('late', 'POST', `/api/invites/${invite.id}/decline`)).status, 200, 'decline');
    ok(!(await slugOf('late')).includes('circle-shop'), 'declining gave the store');
    eq(
      (await callAs('admin', 'POST', '/api/invites', { slug: 'circle-shop', to: 'c@x.com' }))
        .status,
      200,
      'invite again',
    );
  });

  await step(
    late,
    'accepting the invitation shows the store, its invoice and its contract to sign',
    async () => {
      await late.reload();
      await late.waitForSelector('[data-testid=invites]', { timeout: 10000 });
      await late.getByTestId('invite-accept').click();
      await late.waitForSelector('[data-testid=invites]', { state: 'hidden', timeout: 10000 });
      ok((await slugOf('late')).includes('circle-shop'), 'the store is still hidden');
      const mine = ((await callAs('late', 'GET', '/api/contracts')).contracts || []).find(
        (item) => item.slug === 'circle-shop',
      );
      ok(mine && mine.canSign, 'the contract is not waiting for the new admin');
      ok(
        (await callAs('late', 'GET', '/api/billing')).invoices.some(
          (item) => item.slug === 'circle-shop',
        ),
        'the invoice is still hidden',
      );
      const owners = ((await callAs('admin', 'GET', '/api/contracts')).contracts || []).find(
        (item) => item.slug === 'circle-shop',
      );
      ok(owners && !owners.complete, 'the contract still looks fully signed');
    },
  );

  await step(late, 'the store’s admin sees the Invite button, the others do not', async () => {
    const mineView = async (who) =>
      ((await callAs(who, 'GET', '/api/contracts')).contracts || []).find(
        (item) => item.slug === 'circle-shop',
      );
    const detail = async (who) => (await callAs(who, 'GET', '/api/contracts/circle-shop')).contract;
    ok((await detail('admin')).canInvite === true, 'the admin it belongs to cannot invite');
    ok((await detail('late')).canInvite === false, 'a later admin can invite');
    ok((await detail('admin2')).canInvite === false, 'another admin can invite');
    ok((await detail('owner')).canInvite === true, 'the owner cannot invite');
    void mineView;
  });

  // leave things as the later sections expect them
  await callAs('owner', 'POST', '/api/team/remove', { email: 'c@x.com' });
  for (const [kind, id] of [
    ['customer', 'circle-shop'],
    ['contract', 'circle-shop'],
    ['invoice', invoice.invoice.id],
  ])
    db.del(kind, id);
  await late.context().close();
});

await run('console-codes', async () => {
  const owner = await openAs('owner', 'store/beta');
  await step(
    owner,
    'switching a store off asks for an emailed code, and a wrong code is refused',
    async () => {
      await owner.waitForSelector('text=Switch off', { timeout: 10000 });
      const before = sentMail.length;
      await owner.getByRole('button', { name: /Switch off now/ }).click();
      await owner.getByRole('button', { name: 'Switch off now', exact: true }).click();
      await owner.waitForSelector('[data-testid=stepup-code]', { timeout: 10000 });
      const mail = await waitMail('owner@x.com', /^Your code/, before);
      ok(/Expire the subscription of Beta Mart|Beta Mart/.test(mail.subject), mail.subject);
      await enterCode(owner, codeFrom(mail) === '000000' ? '111111' : '000000');
      await owner.waitForSelector('text=not right', { timeout: 5000 });
      await cancelCode(owner);
    },
  );
  await step(owner, 'deleting a store asks for a code after typing its name', async () => {
    const before = sentMail.length;
    await owner.getByRole('button', { name: /Delete store/ }).click();
    await owner.locator('input[placeholder="Beta Mart"]').fill('Beta Mart');
    await owner.getByRole('button', { name: 'Delete everything' }).click();
    await owner.waitForSelector('[data-testid=stepup-code]', { timeout: 10000 });
    const mail = await waitMail('owner@x.com', /^Your code/, before);
    ok(/Delete Beta Mart/.test(mail.subject), mail.subject);
    await cancelCode(owner);
  });
  await step(owner, 'the API refuses delete, switch-off and settings without a code', async () => {
    for (const [path, body] of [
      ['/api/customers/beta/delete', { confirm: 'Beta Mart' }],
      ['/api/customers/beta/expire', {}],
      ['/api/customers/beta/env', { changes: {} }],
    ]) {
      const out = await callAs('owner', 'POST', path, body);
      eq(out.status, 428, `${path} was not guarded`);
      eq(out.code, 'code_required', path);
    }
  });
  await step(
    owner,
    'a right code lets the action through (once, and only for that action)',
    async () => {
      const before = sentMail.length;
      const first = await callAs('owner', 'POST', '/api/customers/beta/env', {
        changes: { X: '1' },
      });
      const code = codeFrom(await waitMail('owner@x.com', /^Your code/, before));
      const other = await callAs(
        'owner',
        'POST',
        '/api/customers/beta/env',
        { changes: { X: '2' } },
        { 'x-confirm-id': first.id, 'x-confirm-code': code },
      );
      eq(other.code, 'code_wrong', 'a code for another request was accepted');
      const done = await callAs(
        'owner',
        'POST',
        '/api/customers/beta/env',
        { changes: { X: '1' } },
        { 'x-confirm-id': first.id, 'x-confirm-code': code },
      );
      ok(
        done.status !== 428 && done.status !== 403,
        `the right code was refused: ${JSON.stringify(done).slice(0, 160)}`,
      );
      const reuse = await callAs(
        'owner',
        'POST',
        '/api/customers/beta/env',
        { changes: { X: '1' } },
        { 'x-confirm-id': first.id, 'x-confirm-code': code },
      );
      ok(reuse.status === 403 || reuse.status === 428, 'a code worked twice');
    },
  );
  await owner.context().close();
});

await run('console-caches', async () => {
  const owner = await openAs('owner', 'caches');
  await step(
    owner,
    'the store picker is the app’s own dropdown, inside the store card',
    async () => {
      await owner.waitForSelector('[data-testid=cache-store] .sel-t', { timeout: 45000 });
      eq(await owner.locator('#main select').count(), 0, 'a browser-native select is on the page');
      await owner.locator('[data-testid=cache-store] .sel-t').click();
      ok(
        (await owner.locator('.sel-pop').innerText()).includes('Beta Mart'),
        'the dropdown does not list the stores',
      );
      await owner.getByRole('option', { name: /Beta Mart/ }).click();
      await owner.waitForTimeout(500);
      ok(
        (await owner.locator('[data-testid=cache-store] .sel-t').innerText()).includes('Beta Mart'),
        'the dropdown did not change store',
      );
    },
  );
  await step(owner, 'a sales partner cannot reach the caches page', async () => {
    eq(
      (await callAs('manager', 'POST', '/api/cache/beta/invalidate', { what: 'all' })).status,
      403,
      'partner',
    );
  });
  await owner.context().close();
});

await run('console-people-and-approvals', async () => {
  const owner = await openAs('owner', 'partners');
  await step(
    owner,
    'the people screen lists admins, and sales partners on the other tab',
    async () => {
      await owner.waitForSelector('text=a@x.com', { timeout: 30000 }); // the page waits behind the store list, which reads every store
      ok((await text(owner)).includes('b@x.com'), 'an admin is missing');
      await owner.getByText('Sales partners', { exact: true }).first().click();
      await owner.waitForSelector('text=m@x.com', { timeout: 10000 });
    },
  );
  await owner.context().close();
  const manager = await openAs('manager');
  await step(manager, 'what a sales partner changes becomes a request for the admins', async () => {
    const out = await callAs('manager', 'POST', '/api/customers/acme/limits', { maxProducts: 50 });
    ok(out.needsApproval === true || out.status === 200, JSON.stringify(out).slice(0, 160));
  });
  await manager.context().close();
  const admin = await openAs('admin', 'approvals');
  await step(admin, 'the admin sees the request in Approvals', async () => {
    await admin.waitForTimeout(600);
    ok(/acme|Acme/i.test(await text(admin)), (await text(admin)).slice(0, 200));
    await snap(admin, 'approvals-list');
  });
  await admin.context().close();
});

await run('console-member', async () => {
  const page = await openAs('member');
  await step(page, 'a free account sees its own small page, with no Console menus', async () => {
    await page.waitForSelector('[data-testid=member-create]', { timeout: 10000 });
    const side = await sidebar(page);
    ok(/Your store/.test(side) && /Activity/.test(side), `the menu is ${side}`);
    ok(!/Billing|People|Setup|Contracts/.test(side), `the menu shows Console screens: ${side}`);
  });
  await step(page, 'Create your store opens a side panel that asks for a name', async () => {
    await page.getByTestId('member-create').click();
    await page.getByTestId('member-name').waitFor();
    ok(await page.getByTestId('member-go').isVisible(), 'no create button in the panel');
  });
  await step(page, 'the Activity page opens', async () => {
    await page.evaluate(() => (location.hash = '#/activity'));
    await page.waitForSelector('text=What we did for your account', { timeout: 10000 });
  });
  await page.context().close();
});

await run('console-billing', async () => {
  const admin = await openAs('admin', 'billing');
  await step(admin, 'billing lists the invoices', async () => {
    await admin.waitForTimeout(600);
    ok(/INV-0001/.test(await text(admin)), (await text(admin)).slice(0, 200));
  });
  await step(
    admin,
    'billing shows overdue first, filters, and records a payment from the row',
    async () => {
      const dayMs = 864e5;
      const at = (days) => new Date(Date.now() + days * dayMs).toISOString();
      const made = (index, status, dueIn, extra = {}) => ({
        id: `m${index}`,
        no: `INV-${String(100 + index).padStart(4, '0')}`,
        slug: `shop-${index}`,
        customer: [
          'Voltix',
          'Nightynight',
          'Circle Shop',
          'Green Mart',
          'Bloom Florist',
          'Cake House',
        ][index % 6],
        billTo: { name: 'Owner', email: 'owner@shop.example' },
        currency: 'Rs.',
        total: 12000 + index * 3500,
        issued: at(dueIn - 7),
        due: at(dueIn),
        status,
        lines: [],
        history: [
          { at: at(dueIn - 7), text: 'Invoice created' },
          { at: at(dueIn - 7), text: 'Emailed to owner@shop.example' },
        ],
        ...extra,
      });
      const invoices = [
        made(1, 'sent', -9),
        made(2, 'sent', -2),
        made(3, 'sent', 2),
        made(4, 'sent', 12),
        made(5, 'draft', 6),
        ...Array.from({ length: 10 }, (_, index) =>
          made(10 + index, 'paid', -20 - index, {
            paid: { at: at(-18 - index), method: 'Bank transfer' },
          }),
        ),
        made(30, 'void', -30),
      ];
      await admin.route('**/api/billing', (route) =>
        route.fulfill({
          json: {
            currency: 'Rs.',
            emailReady: true,
            methods: ['Bank transfer', 'Cash'],
            invoices,
            needs: [],
            waiting: { count: 5, total: 128000, overdue: 2 },
            paidThisMonth: 96000,
          },
        }),
      );
      await admin.evaluate(() => (location.hash = '#/'));
      await admin.evaluate(() => (location.hash = '#/billing'));
      await admin.reload();
      await admin.getByTestId('invoice-row').first().waitFor();
      eq(
        await admin.getByTestId('invoice-row').count(),
        5,
        'it opens on what is waiting for payment',
      );
      ok(
        /Overdue by 9 days/.test(await admin.getByTestId('invoice-row').first().innerText()),
        'the most overdue is first',
      );
      await admin.getByRole('tab', { name: /^Overdue/ }).click();
      eq(await admin.getByTestId('invoice-row').count(), 2, 'the Overdue filter');
      await admin.getByRole('tab', { name: /^All/ }).click();
      eq(await admin.getByTestId('invoice-row').count(), 12, 'a long list shows twelve at a time');
      await admin.getByPlaceholder('Find an invoice or store').fill('circle');
      ok((await admin.getByTestId('invoice-row').count()) > 0, 'search finds a store');
      await admin.getByPlaceholder('Find an invoice or store').fill('');
      await admin.getByRole('tab', { name: /^Waiting for payment/ }).click();
      if (process.env.E2E_SHOTS)
        await admin.screenshot({
          path: `${process.env.E2E_SHOTS}/billing-page.png`,
          fullPage: true,
        });
      await admin.setViewportSize({ width: 390, height: 844 });
      await admin.waitForTimeout(300);
      await snap(admin, 'billing-mobile');
      await admin.setViewportSize({ width: 1280, height: 900 });
      await admin.route('**/api/billing/invoices/*/doc*', (route) =>
        route.fulfill({
          json: {
            html: '<body style="font:16px sans-serif;padding:24px"><h1>Invoice</h1><p>Total due Rs. 15,500</p></body>',
          },
        }),
      );
      await admin.getByTestId('invoice-row').first().locator('.bl-main').click();
      await admin.getByRole('tab', { name: /^History/ }).waitFor();
      await admin.waitForTimeout(400);
      await snap(admin, 'invoice-panel');
      await admin.getByRole('tab', { name: /^History/ }).click();
      await admin.getByTestId('invoice-history').waitFor();
      await snap(admin, 'invoice-history');
      await admin
        .locator('dialog[open]')
        .getByRole('tab', { name: 'Invoice', exact: true })
        .click();
      await admin.getByRole('button', { name: /^Payment received/ }).click();
      await admin
        .getByText(/Payment received|How was it paid/i)
        .first()
        .waitFor();
      await admin.unroute('**/api/billing/invoices/*/doc*');
      await admin.unroute('**/api/billing');
    },
  );
  await step(admin, 'activity lists tasks by day with filters and opens one', async () => {
    const at = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
    const task = (id, title, store, who, status, hours) => ({
      id,
      title,
      store,
      who,
      by: who,
      status,
      startedAt: at(hours),
    });
    const tasks = [
      task('t1', 'Update Voltix to 1.24.1', 'voltix', 'a@x.com', 'done', 0.5),
      task('t2', 'Record payment INV-0042', 'voltix', 'a@x.com', 'done', 2),
      task('t3', 'Update Nightynight to 1.24.1', 'nightynight', 'a@x.com', 'failed', 3),
      task('t4', 'Set up Bloom Florist', 'bloom', 'm@x.com', 'running', 4),
      task('t5', 'Update all stores', '', 'a@x.com', 'interrupted', 27),
      ...Array.from({ length: 12 }, (_, index) =>
        task(
          `o${index}`,
          `Switch on branches for Shop ${index}`,
          `shop-${index}`,
          'a@x.com',
          'done',
          30 + index * 9,
        ),
      ),
    ];
    await admin.route('**/api/activity?*', (route) =>
      route.fulfill({
        json: { tasks, stores: ['voltix', 'nightynight', 'bloom'], people: ['a@x.com', 'm@x.com'] },
      }),
    );
    await admin.evaluate(() => (location.hash = '#/'));
    await admin.evaluate(() => (location.hash = '#/activity'));
    await admin.reload();
    await admin.getByTestId('activity-table').waitFor();
    ok((await admin.locator('.ls-day').count()) >= 2, 'tasks are grouped by day');
    await admin.getByTestId('filter-failed').click();
    eq(await admin.locator('.ls-row').count(), 1, 'the Failed filter');
    await admin.getByTestId('filter-all').click();
    await snap(admin, 'activity-list');
    await admin.unroute('**/api/activity?*');
  });
  await step(admin, 'the audit trail lists changes by day and filters by result', async () => {
    const at = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
    const entry = (hours, by, role, what, store, result, extra = {}) => ({
      at: at(hours),
      by,
      role,
      what,
      store,
      result,
      ip: '203.0.113.7',
      details: [],
      error: '',
      ...extra,
    });
    const entries = [
      entry(0.3, 'a@x.com', 'admin', 'Switched on time slots for', 'voltix', 'ok', {
        details: ['enabled: yes'],
      }),
      entry(1, 'm@x.com', 'manager', 'Asked to change the limits of', 'acme', 'approval', {
        details: ['MaxProducts: 60'],
      }),
      entry(2, 'm@x.com', 'manager', 'Tried to switch off', 'voltix', 'denied', {
        error: 'Your access does not include this.',
      }),
      entry(5, 'a@x.com', 'admin', 'Updated', 'nightynight', 'failed', {
        error: 'The store did not answer in time.',
      }),
      entry(26, 'a@x.com', 'admin', 'Signed contract', 'circle-shop', 'ok'),
      ...Array.from({ length: 12 }, (_, index) =>
        entry(30 + index * 7, 'a@x.com', 'admin', 'Recorded a payment for', `shop-${index}`, 'ok'),
      ),
    ];
    await admin.route('**/api/audit?*', (route) =>
      route.fulfill({
        json: {
          entries,
          people: ['a@x.com', 'm@x.com'],
          stores: ['voltix', 'acme', 'nightynight'],
        },
      }),
    );
    await admin.evaluate(() => (location.hash = '#/'));
    await admin.evaluate(() => (location.hash = '#/activity'));
    await admin.reload();
    await admin.getByTestId('activity-tab-audit').click();
    await admin.getByTestId('audit-table').waitFor();
    ok((await admin.locator('.ls-day').count()) >= 2, 'entries are grouped by day');
    await admin.getByTestId('filter-denied').click();
    eq(await admin.locator('.ls-row').count(), 1, 'the Not allowed filter');
    await admin.getByTestId('filter-all').click();
    await snap(admin, 'audit-trail');
    await admin.unroute('**/api/audit?*');
  });
  await step(admin, 'the agreement stays folded until Show agreement is pressed', async () => {
    await admin.evaluate(() => (location.hash = '#/'));
    await admin.evaluate(() => (location.hash = '#/agreements'));
    await admin.reload();
    await admin.getByTestId('agreement-card').waitFor();
    await snap(admin, 'agreements-page');
    await admin.getByTestId('show-agreement').click();
    await admin.locator('dialog[open]').waitFor();
    await admin.waitForTimeout(400);
    await snap(admin, 'agreement-shown');
    await admin.locator('dialog[open] button.p', { hasText: 'Close' }).click();
  });
  await step(admin, 'commissions show the money flow and open a store', async () => {
    const people = [
      { name: 'm@x.com', kind: 'partner', stores: 2, amount: 4200 },
      { name: 'n@x.com', kind: 'partner', stores: 1, amount: 1500 },
      { name: 'a@x.com', kind: 'admin', stores: 1, amount: 800 },
    ];
    const row = (slug, store, brought, received, rate, cost, share) => {
      const commission = Math.round((received * rate) / 100);
      const net = Math.max(0, commission - cost);
      const paid = brought.kind === 'company' ? 0 : Math.round((net * share) / 100);
      return {
        slug,
        store,
        brought,
        received,
        rate,
        commission,
        cost,
        net,
        share,
        paid,
        company: net - paid,
      };
    };
    const rows = [
      row('voltix', 'Voltix', { name: 'm@x.com', kind: 'partner' }, 60000, 10, 500, 50),
      row('night', 'Nightynight', { name: 'm@x.com', kind: 'partner' }, 36000, 12, 500, 50),
      row('bloom', 'Bloom Florist', { name: 'n@x.com', kind: 'partner' }, 18000, 10, 300, 100),
      row('mart', 'Green Mart', { name: 'a@x.com', kind: 'admin' }, 12000, 10, 0, 70),
      row('cake', 'Cake House', { name: '', kind: 'company' }, 9000, 10, 0, 0),
    ];
    const total = (key) => rows.reduce((all, item) => all + item[key], 0);
    await admin.route('**/api/billing/commissions*', (route) =>
      route.fulfill({
        json: {
          month: '2026-12',
          months: ['2026-12', '2026-11', '2026-10'],
          currency: 'Rs.',
          partner: false,
          rows,
          summary: {
            received: total('received'),
            commission: total('commission'),
            cost: total('cost'),
            net: total('net'),
            gap: 0,
            paid: total('paid'),
            company: total('company'),
            people,
          },
        },
      }),
    );
    await admin.evaluate(() => (location.hash = '#/'));
    await admin.evaluate(() => (location.hash = '#/commissions'));
    await admin.reload();
    await admin.getByTestId('commission-flow').waitFor();
    eq(
      await admin.getByTestId('commissions-stores').locator('.cm-store').count(),
      5,
      'every store has a line',
    );
    ok(
      /Voltix/.test(await admin.locator('.cm-line').first().innerText()),
      'the biggest commission is first',
    );
    await admin.getByRole('button', { name: /^m@x\.com/ }).click();
    eq(
      await admin.getByTestId('commissions-stores').locator('.cm-store').count(),
      3 - 1,
      'a person narrows the stores to theirs',
    );
    await admin.getByTestId('commissions-stores').locator('.cm-line').first().click();
    await admin.locator('.cm-math').waitFor();
    await snap(admin, 'commissions-page');
    await admin.unroute('**/api/billing/commissions*');
  });
  await admin.context().close();
});

// ---- the commission page against figures worked out by hand: two sales partners, an admin and the company, a store that starts next month,
// payments from other months, an unpaid invoice, and cents that need rounding
await run('console-commission-math', async () => {
  const OWED = {
    'alpha-ps': {
      received: 65000,
      commission: 6500,
      cost: 500,
      net: 6000,
      paid: 3000,
      company: 3000,
      gap: 0,
    },
    'bravo-ps': {
      received: 30000,
      commission: 3750,
      cost: 200,
      net: 3550,
      paid: 1420,
      company: 2130,
      gap: 0,
    },
    'charlie-ps': {
      received: 20000,
      commission: 1600,
      cost: 5000,
      net: 0,
      paid: 0,
      company: 0,
      gap: 3400,
    },
    'delta-ad': {
      received: 10000,
      commission: 1000,
      cost: 100,
      net: 900,
      paid: 225,
      company: 675,
      gap: 0,
    },
    'echo-co': {
      received: 8000,
      commission: 1200,
      cost: 300,
      net: 900,
      paid: 0,
      company: 900,
      gap: 0,
    },
    'foxtrot-ps': { received: 0, commission: 0, cost: 0, net: 0, paid: 0, company: 0, gap: 0 },
    'hotel-ps': {
      received: 1234.56,
      commission: 92.59,
      cost: 0.5,
      net: 92.09,
      paid: 30.39,
      company: 61.7,
      gap: 0,
    },
  };
  const money = (number) => `Rs. ${Number(number).toLocaleString('en-US')}`;
  const near = (left, right, what) =>
    ok(Math.abs(left - right) < 0.005, `${what}: expected ${right}, the Console says ${left}`);
  let statement = null;
  await step(null, "every store's row matches the figures worked out by hand", async () => {
    statement = await callAs('owner', 'GET', `/api/billing/commissions?month=${MONTH}`);
    eq(statement.status, 200, 'the owner cannot read the statement');
    const rows = Object.fromEntries(statement.rows.map((row) => [row.slug, row]));
    ok(!rows['golf-ps'], 'a contract that starts next month is in this month');
    for (const [slug, want] of Object.entries(OWED)) {
      ok(rows[slug], `${slug} is missing from the statement`);
      for (const [key, value] of Object.entries(want))
        near(rows[slug][key], value, `${slug} ${key}`);
    }
  });
  await step(
    null,
    'the totals add up, and the company is not paid a share it gave away',
    async () => {
      const sum = (key) => statement.rows.reduce((all, row) => all + row[key], 0);
      for (const key of ['received', 'commission', 'cost', 'net', 'paid', 'company', 'gap'])
        near(statement.summary[key], sum(key), `total ${key}`);
      near(
        statement.summary.net,
        statement.summary.paid + statement.summary.company,
        'what is left = shares + company',
      );
      near(
        statement.summary.commission - statement.summary.net,
        statement.rows.reduce((all, row) => all + Math.min(row.cost, row.commission), 0),
        'commission − left = cost actually covered',
      );
    },
  );
  await step(null, 'each person gets the sum of their stores', async () => {
    const person = (email) => statement.summary.people.find((item) => item.email === email);
    near(person('p1@x.com').amount, 4420, 'p1 total');
    eq(person('p1@x.com').stores, 2, 'p1 stores (the one that starts next month is not counted)');
    near(person('p2@x.com').amount, 30.39, 'p2 total');
    eq(person('p2@x.com').stores, 3, 'p2 stores');
    near(person('ad1@x.com').amount, 225, 'the admin total');
    ok(
      !statement.summary.people.some((item) => item.kind === 'company'),
      'the company is listed as a person',
    );
  });
  await step(
    null,
    'a sales partner sees only their own stores and none of the company figures',
    async () => {
      const one = await callAs('p1', 'GET', `/api/billing/commissions?month=${MONTH}`);
      eq(
        one.rows
          .map((row) => row.slug)
          .sort()
          .join(),
        'alpha-ps,bravo-ps',
        'p1 sees the wrong stores',
      );
      ok(
        one.rows.every((row) => !('cost' in row) && !('company' in row) && !('net' in row)),
        'a partner sees the company cost or profit',
      );
      near(one.summary.received, 95000, 'p1 received');
      near(one.summary.commission, 10250, 'p1 commission');
      near(one.summary.paid, 4420, 'p1 gets');
      eq(one.summary.people.length, 0, 'a partner sees what other people get');
      const two = await callAs('p2', 'GET', `/api/billing/commissions?month=${MONTH}`);
      eq(
        two.rows
          .map((row) => row.slug)
          .sort()
          .join(),
        'charlie-ps,foxtrot-ps,hotel-ps',
        'p2 sees the wrong stores',
      );
      near(two.summary.paid, 30.39, 'p2 gets');
    },
  );
  await step(null, 'a month with no payments is empty, not wrong', async () => {
    const old = await callAs(
      'owner',
      'GET',
      `/api/billing/commissions?month=${shiftMonth(MONTH, -3)}`,
    );
    ok(
      !old.rows.some((row) => OWED[row.slug]),
      'stores are listed in a month before their contract',
    );
    near(old.summary.received, 0, 'received in an old month');
  });
  const page = await openAs('owner', 'commissions');
  await step(page, 'the page shows the same figures, row by row and in the flow', async () => {
    await page.getByTestId('commissions-stores').waitFor();
    for (let tries = 0; tries < 5; tries++) {
      const more = page.getByRole('button', { name: /^Show \d+ more/ });
      if (!(await more.count())) break;
      await more.first().click();
    }
    for (const [slug, want] of Object.entries(OWED)) {
      const row = page.getByTestId(`commission-${slug}`);
      await row.waitFor();
      const shown = (await row.innerText()).replace(/\s+/g, ' ');
      ok(
        shown.includes(money(want.received)),
        `${slug}: "Paid us" is not ${money(want.received)} in "${shown}"`,
      );
      const theirs = slug === 'echo-co' ? want.company : want.paid;
      ok(shown.includes(money(theirs)), `${slug}: the share is not ${money(theirs)} in "${shown}"`);
    }
    const flow = (await page.getByTestId('commission-flow').innerText()).replace(/\s+/g, ' ');
    for (const key of ['received', 'commission', 'net', 'paid', 'company'])
      ok(
        flow.includes(money(statement.summary[key])),
        `the flow does not show ${key} ${money(statement.summary[key])}: ${flow}`,
      );
  });
  await step(page, 'opening a store shows the working, line by line', async () => {
    await page.getByTestId('commission-alpha-ps').locator('.cm-line').click();
    const math = (
      await page.getByTestId('commission-alpha-ps').locator('.cm-math').innerText()
    ).replace(/\s+/g, ' ');
    for (const part of ['Rs. 65,000', 'Commission at 10%', 'Rs. 6,500', 'Rs. 6,000', 'Rs. 3,000'])
      ok(math.includes(part), `the working does not show "${part}": ${math}`);
    await snap(page, 'commissions-real');
  });
  await page.context().close();
});

// ---- a store the owner set up is invisible below the owner, and is in nobody else's figures
await run('console-owner-store-hidden', async () => {
  const near = (left, right, what) =>
    ok(Math.abs(left - right) < 0.005, `${what}: expected ${right}, got ${left}`);
  const slugs = (list) => (list || []).map((item) => item.slug);
  await step(
    null,
    'the owner sees the store, its invoices and the money in the billing figures',
    async () => {
      const billing = await callAs('owner', 'GET', '/api/billing');
      ok(
        billing.invoices.some((item) => item.slug === OWNER_STORE),
        'the owner cannot see their own store invoices',
      );
      ok(
        billing.stores.some((item) => item.slug === OWNER_STORE),
        'the owner cannot see their own store',
      );
    },
  );
  for (const who of ['admin', 'late', 'p1', 'p2']) {
    await step(
      null,
      `${who} cannot see the owner's store, its invoices or its contract`,
      async () => {
        const billing = await callAs(who, 'GET', '/api/billing');
        ok(
          !billing.invoices.some((item) => item.slug === OWNER_STORE),
          `${who} sees the invoices of the owner's store`,
        );
        ok(
          !billing.stores.some((item) => item.slug === OWNER_STORE),
          `${who} sees the owner's store in billing`,
        );
        const contracts = await callAs(who, 'GET', '/api/contracts');
        ok(
          !slugs(contracts.contracts).includes(OWNER_STORE) &&
            !slugs(contracts.missing).includes(OWNER_STORE),
          `${who} sees the owner's store among contracts`,
        );
        const commissions = await callAs(who, 'GET', `/api/billing/commissions?month=${MONTH}`);
        ok(
          !commissions.rows.some((row) => row.slug === OWNER_STORE),
          `${who} has the owner's store in commissions`,
        );
      },
    );
  }
  await step(null, "the money of the owner's store is in nobody else's totals", async () => {
    const owner = await callAs('owner', 'GET', '/api/billing');
    const admin = await callAs('admin', 'GET', '/api/billing');
    const sum = (list, status) =>
      list.filter((item) => item.status === status).reduce((all, item) => all + item.total, 0);
    // besides the owner's store, the admin does not see Delta Toys either: an admin brought it in, so only that admin's circle sees it
    const lacking = owner.invoices
      .filter((item) => !admin.invoices.some((seen) => seen.id === item.id))
      .map((item) => item.slug);
    ok(
      lacking.every((slug) => [OWNER_STORE, 'delta-ad'].includes(slug)),
      `the admin is missing other stores: ${lacking}`,
    );
    near(
      sum(owner.invoices, 'paid') - sum(admin.invoices, 'paid'),
      7777 + 10000,
      'paid money the admin is not shown',
    );
    near(
      sum(owner.invoices, 'sent') - sum(admin.invoices, 'sent'),
      4321,
      'unpaid money the admin is not shown',
    );
  });
});

// ---- alignment and spacing, on a computer and on a phone
await run('console-layout', async () => {
  const probe = () => {
    const problems = [];
    const shown = (el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== 'hidden' &&
        style.position !== 'fixed'
      );
    };
    if (document.documentElement.scrollWidth > innerWidth + 1)
      problems.push(
        `the page scrolls sideways (${document.documentElement.scrollWidth}px in ${innerWidth}px)`,
      );
    for (const strip of document.querySelectorAll('.tabs'))
      if (shown(strip) && strip.scrollWidth > strip.clientWidth + 1)
        problems.push('a row of tabs scrolls sideways');
    const main = document.querySelector('#main');
    let root = main;
    while (root.children.length === 1 && shown(root.children[0])) root = root.children[0];
    const sections = [...root.children].filter(shown);
    for (let index = 1; index < sections.length; index++) {
      const above = sections[index - 1].getBoundingClientRect();
      const below = sections[index].getBoundingClientRect();
      if (below.top < above.top + above.height * 0.5) continue; // side by side
      const gap = Math.round(below.top - above.bottom);
      const name = (el) => el.className || el.tagName;
      if (gap < 0)
        problems.push(
          `"${name(sections[index])}" overlaps "${name(sections[index - 1])}" by ${-gap}px`,
        );
      if (gap > 72) problems.push(`${gap}px of empty space above "${name(sections[index])}"`);
    }
    const last = sections.at(-1);
    if (last) {
      const tail = Math.round(
        document.documentElement.scrollHeight - (last.getBoundingClientRect().bottom + scrollY),
      );
      if (tail < 16) problems.push(`only ${tail}px below the last section`);
      if (document.documentElement.scrollHeight > innerHeight + 1 && tail > 160)
        problems.push(`${tail}px of empty space below the last section`);
    }
    for (const bar of document.querySelectorAll('.cm-month, .bl-tools, .ap-bar, .cm-head, .row')) {
      if (!shown(bar)) continue;
      const items = [...bar.children].filter((el) => shown(el) && !el.classList.contains('sp'));
      if (items.length < 2) continue;
      const boxes = items.map((el) => el.getBoundingClientRect());
      const top = Math.min(...boxes.map((box) => box.top));
      const lowest = Math.max(...boxes.map((box) => box.top));
      if (lowest - top > Math.min(...boxes.map((box) => box.height)) / 2) continue; // wrapped onto two lines
      const centres = boxes.map((box) => box.top + box.height / 2);
      if (Math.max(...centres) - Math.min(...centres) > 3)
        problems.push(
          `the controls in "${bar.className}" are not on one line (${Math.round(Math.max(...centres) - Math.min(...centres))}px apart)`,
        );
    }
    const month = document.querySelector('.cm-month');
    if (month && shown(month)) {
      const heights = [...month.children]
        .filter(shown)
        .map((el) => Math.round(el.getBoundingClientRect().height));
      if (Math.max(...heights) - Math.min(...heights) > 2)
        problems.push(`the month controls differ in height: ${heights.join(', ')}`);
    }
    return problems;
  };
  const ROUTES = [
    'overview',
    'billing',
    'commissions',
    'contracts',
    'activity',
    'approvals',
    'agreements',
    'people',
    'access',
    'store/acme/subscription',
  ];
  for (const [label, size] of [
    ['computer', { width: 1280, height: 900 }],
    ['phone', { width: 390, height: 844 }],
  ]) {
    const page = await openAs('owner', '', size);
    await step(
      page,
      `on a ${label}: every screen is aligned, evenly spaced and has room at the bottom`,
      async () => {
        const found = [];
        for (const route of ROUTES) {
          await page.evaluate((value) => (location.hash = `#/${value}`), route);
          await page.waitForTimeout(900);
          for (const problem of await page.evaluate(probe)) found.push(`${route}: ${problem}`);
        }
        eq(found.length, 0, found.join(' | '));
      },
    );
    if (label === 'phone') {
      await step(
        page,
        'on a phone the store tabs are one dropdown, and it changes the tab',
        async () => {
          await page.evaluate(() => (location.hash = '#/store/acme/subscription'));
          await page.getByTestId('tabs-mobile').waitFor();
          ok(
            !(await page.locator('.tabs.has-m').isVisible()),
            'the scrolling tab strip is still shown',
          );
          await snap(page, 'phone-store-tabs');
          await page.getByTestId('tabs-mobile').locator('.sel-t').click();
          await page.getByRole('option', { name: 'Marketing' }).click();
          await page.waitForFunction(() => location.hash.endsWith('/marketing'));
          await page.waitForFunction(() =>
            document.querySelector('[data-testid=tabs-mobile]')?.innerText.includes('Marketing'),
          );
        },
      );
      await step(page, 'on a phone the commission page and billing look right', async () => {
        await page.evaluate(() => (location.hash = '#/commissions'));
        await page.getByTestId('commissions').waitFor();
        await page.waitForTimeout(500);
        await snap(page, 'phone-commissions');
        await page.evaluate(() => (location.hash = '#/billing'));
        await page.waitForTimeout(700);
        await snap(page, 'phone-billing');
      });
    } else {
      await step(page, 'on a computer the tabs stay a row and the dropdown is hidden', async () => {
        await page.evaluate(() => (location.hash = '#/store/acme/subscription'));
        await page.locator('.tabs.has-m').waitFor();
        ok(
          !(await page.getByTestId('tabs-mobile').isVisible()),
          'the phone dropdown shows on a computer',
        );
      });
    }
    await page.context().close();
  }
});

await step(null, 'no page raised a script error in any screen', async () => {
  ok(!pageErrors.length, pageErrors.slice(0, 3).join(' | '));
});

await browser.close();
child.kill('SIGTERM');
fakeResend.close();
rmSync(dir, { recursive: true, force: true });
const failed = results.filter((item) => !item.pass);
const mine = results.filter((item) => item.section?.startsWith('console-') || !item.section);
writeFileSync(`${REPORT}/console-results.json`, JSON.stringify(mine, null, 2));
console.log(`\n${mine.length - failed.length}/${mine.length} Console checks passed`);
if (failed.length) {
  console.log(`\nServer log (last lines):\n${serverLog.join('').slice(-1500)}`);
  // Last, so it is the first thing seen at the bottom of a long log
  console.log('\nFailed checks:');
  for (const item of failed)
    console.log(
      `  ✗ ${item.name}\n      ${item.error ?? ''}\n      screenshot: ${item.shot ?? ''}`,
    );
  process.exit(1);
}
void REPORT;
