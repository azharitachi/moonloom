// Measures every storefront (and the busiest staff) endpoint: time, database round trips and size.
//   node scripts/profile-api.mjs --url=http://localhost:8799 [--budget]   (--budget fails if an endpoint goes over its budget)
// The store should have products in it (node tests/e2e/run.mjs --serve, then import the workbook and run the demo script).
const arg = (key, data) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? data;
const base = arg('url', 'http://localhost:8799').replace(/\/$/, '');
const budget = process.argv.includes('--budget');
const jsonHeaders = { origin: base, 'content-type': 'application/json' };
jsonHeaders['x-app-token'] = (
  await (await fetch(`${base}/api/app-token`, { method: 'POST', headers: jsonHeaders })).json()
).token;

async function call(method, path, { token, body, headers = {} } = {}) {
  const t0 = performance.now();
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { ...jsonHeaders, ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    ms: Math.round(performance.now() - t0),
    q: Number(res.headers.get('x-db-queries') ?? -1),
    bytes: text.length,
    json: (() => {
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    })(),
  };
}

const admin = (
  await call('POST', '/auth/login', {
    body: { email: 'admin@moonloom.pk', password: 'ChangeMe123!' },
  })
).json;
if (!admin?.token) throw new Error('Could not sign in as the admin of the test store.');
const adminToken = admin.token;
const email = `profile${Date.now()}@example.com`;
const reg = (
  await call('POST', '/auth/register', {
    body: { name: 'Profile Shopper', email, password: 'Shopper#12345', phone: '03001234567' },
  })
).json;
const customerToken = reg?.token;
const prods = (await call('GET', '/products?limit=40')).json;
const list = prods.items || prods.products || [];
const slug = list.find((item) => !item.rx_required)?.slug || list[0]?.slug;
const cat = (await call('GET', '/categories')).json;
const catSlug = (cat.items || cat)[0]?.slug;
const variant = (await call('GET', `/products/${slug}`)).json;
const vid = (variant.product || variant).variants?.[0]?.id;

// [label, method, path, options, max queries allowed]
const calls = [
  ['settings (core)', 'GET', '/settings?parts=core', {}, 1],
  ['settings (shop)', 'GET', '/settings?parts=shop', {}, 1],
  ['settings (staff)', 'GET', '/settings?parts=staff', { token: adminToken }, 1],
  ['categories', 'GET', '/categories', {}, 1],
  ['deals', 'GET', '/deals', {}, 1],
  ['products (home page)', 'GET', '/products?limit=12', {}, 1],
  ['products (a category)', 'GET', `/products?category=${catSlug}&limit=24`, {}, 1],
  ['products (search)', 'GET', '/products?q=a&limit=24', {}, 1],
  ['product page', 'GET', `/products/${slug}`, {}, 5],
  ['similar products', 'GET', `/products/${slug}/similar`, {}, 1],
  ['also viewed', 'GET', `/products/${slug}/also-viewed`, {}, 3],
  ['me (shopper)', 'GET', '/auth/me', { token: customerToken }, 2],
  ['wishlist', 'GET', '/account/wishlist', { token: customerToken }, 2],
  ['my orders', 'GET', '/orders/mine', { token: customerToken }, 2],
  ['account', 'GET', '/account', { token: customerToken }, 5],
  [
    'cart quote',
    'POST',
    '/cart/quote',
    { body: { items: [{ variantId: vid, quantity: 1 }] }, token: customerToken },
    3,
  ],
  [
    'branches options',
    'POST',
    '/branches/options',
    { body: { items: [{ variantId: vid, quantity: 1 }] } },
    4,
  ],
  ['app token', 'POST', '/app-token', {}, 1],
  ['admin: dashboard', 'GET', '/admin/dashboard', { token: adminToken }, 4],
  ['admin: products', 'GET', '/admin/products?limit=20&page=1', { token: adminToken }, 3],
  ['admin: orders', 'GET', '/admin/orders?limit=20&page=1', { token: adminToken }, 13],
];
const rows = [];
for (const [label, method, path, object, max] of calls) {
  await call(method, path, object); // the first one warms things up and is not counted
  const runs = [];
  for (let index = 0; index < 3; index++) runs.push(await call(method, path, object));
  const run = runs.sort((left, right) => left.ms - right.ms)[1];
  rows.push({ label, ...run, max });
}
console.log(`\n${'endpoint'.padEnd(26)} status   ms  queries  budget   size`);
let over = 0;
for (const row of rows) {
  const flag = budget && row.q > row.max ? '  ✗ OVER' : '';
  if (flag) over++;
  console.log(
    `${row.label.padEnd(26)} ${String(row.status).padStart(6)} ${String(row.ms).padStart(4)} ${String(row.q).padStart(8)} ${String(row.max).padStart(7)} ${String(row.bytes).padStart(6)}${flag}`,
  );
}
if (over) {
  console.error(`\n${over} endpoint(s) use more database round trips than their budget.`);
  process.exit(1);
}
