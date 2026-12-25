// Opens each storefront page in a real browser and lists the API calls it makes.
// A page may ask for the same thing only once: any repeat is printed and the script exits with 1.
//   node scripts/audit-calls.mjs --url=http://localhost:8799
import { chromium } from 'playwright';

const arg = (key, data) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? data;
const base = arg('url', 'http://localhost:8799').replace(/\/$/, '');
const jsonHeaders = { origin: base, 'content-type': 'application/json' };
const api = async (method, path, body, token) =>
  (
    await fetch(`${base}/api${path}`, {
      method,
      headers: { ...jsonHeaders, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  ).json();
jsonHeaders['x-app-token'] = (await api('POST', '/app-token')).token;
const email = `audit${Date.now()}@example.com`;
const reg = await api('POST', '/auth/register', {
  name: 'Audit Shopper',
  email,
  password: 'Shopper#12345',
  phone: '03001234567',
});
const adminToken = (
  await api('POST', '/auth/login', { email: 'admin@moonloom.pk', password: 'ChangeMe123!' })
).token;
const { items } = await api('GET', '/products?limit=40');
const { slug } = items[0];
const cat = items[0].category_slug;

const TOKEN_KEY = process.env.TOKEN_KEY || 'ml_token';
const pages = [
  ['home', '/', false],
  ['shop', '/shop', false],
  ['category', `/shop?category=${cat}`, false],
  ['search', '/search?q=a', false],
  ['product', `/product/${slug}`, false],
  ['deals', '/deals', false],
  ['checkout', '/checkout', true],
  ['account', '/account', true],
  ['sign in', '/login', false],
  ['admin dashboard', '/admin', 'admin'],
  ['admin orders', '/admin/orders', 'admin'],
  ['admin products', '/admin/products', 'admin'],
  ['admin categories', '/admin/categories', 'admin'],
  ['admin filters', '/admin/filters', 'admin'],
];
const browser = await chromium.launch();
let bad = 0;
for (const [label, path, signedIn] of pages) {
  const ctx = await browser.newContext();
  if (signedIn)
    await ctx.addInitScript(
      ([text, KEY]) => {
        try {
          localStorage.setItem(KEY, text);
        } catch {
          /* ignore */
        }
      },
      [signedIn === 'admin' ? adminToken : reg.token, TOKEN_KEY],
    );
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (event) => {
    if (event.frame() !== page.mainFrame()) return; // an embedded preview is its own page
    const url = new URL(event.url());
    if (url.pathname.startsWith('/api/'))
      calls.push(`${event.method()} ${url.pathname}${url.search}`);
  });
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const count = new Map();
  for (const call of calls) count.set(call, (count.get(call) || 0) + 1);
  const dup = [...count].filter(([, number]) => number > 1);
  console.log(`\n${label} (${path}): ${calls.length} calls, ${count.size} different`);
  for (const [item, number] of count)
    console.log(`   ${number > 1 ? '✗' : ' '} ${number}× ${item}`);
  if (!calls.length) {
    console.log(
      '   ✗ the page made no API calls at all: is the store running with the web app built?',
    );
    bad++;
  }
  if (dup.length) bad += dup.length;
  await ctx.close();
}

// A visit that moves between pages without reloading: what the shell already has must not be asked for again.
{
  const ctx = await browser.newContext();
  await ctx.addInitScript(
    ([text, KEY]) => {
      try {
        localStorage.setItem(KEY, text);
      } catch {
        /* ignore */
      }
    },
    [reg.token, TOKEN_KEY],
  );
  const page = await ctx.newPage();
  const calls = [];
  page.on('request', (event) => {
    if (event.frame() !== page.mainFrame()) return; // an embedded preview is its own page
    const url = new URL(event.url());
    if (url.pathname.startsWith('/api/'))
      calls.push(`${event.method()} ${url.pathname}${url.search}`);
    if (process.env.TRACE && url.pathname.startsWith('/api/'))
      console.log('   ·', event.method(), url.pathname);
  });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  if (process.env.TRACE) console.log('   -- home loaded');
  const go = async (href) => {
    if (process.env.TRACE) console.log('   --', href);
    await page.evaluate((item) => {
      history.pushState({}, '', item);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, href);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
  };
  for (const item of ['/shop', `/product/${slug}`, '/deals', '/account', '/']) await go(item);
  const count = new Map();
  for (const call of calls) count.set(call, (count.get(call) || 0) + 1);
  // list pages may legitimately be asked for again when the visitor returns; the shared basics may not
  const SHARED =
    /\/api\/(settings|categories|deals|auth\/me|account\/wishlist|app-token|account$|orders\/mine)/;
  const dup = [...count].filter(([item, number]) => number > 1 && SHARED.test(item));
  console.log(
    `\njourney (home > shop > product > deals > cart > account > home): ${calls.length} calls`,
  );
  for (const [item, number] of count)
    console.log(`   ${dup.some(([data]) => data === item) ? '✗' : ' '} ${number}× ${item}`);
  bad += dup.length;
  await ctx.close();
}
await browser.close();
if (bad) {
  console.error(`\n${bad} call(s) are made more than once on a page.`);
  process.exit(1);
}
console.log('\nEvery page asks for each thing once.');
