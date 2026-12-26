// Checks that the server's in-memory cache never shows stale data.
//   1. unit checks of api/shared/lib/memo.js (version, age, one load for many callers, failures are not kept)
//   2. against a running store (node tests/e2e/run.mjs --serve, default http://localhost:8799, cache on):
//      - a change made through the API shows in the very next read (the data version moves on)
//      - page views, quotes and sign-in do NOT move the version (they would empty the cache for nothing)
//      - repeated reads cost one database round trip (the subscription/version check)
import assert from 'node:assert/strict';
import { forgetAll, remember } from '../../api/shared/lib/memo.js';

const ok = (match) => console.log(`  ✓ ${match}`);

// ---- 1. the cache itself ----
forgetAll();
let loads = 0;
const load = async () => ++loads;
const rows = await Promise.all([1, 2, 3].map(() => remember('k', { version: 1, ttl: 1000 }, load)));
assert.deepEqual(rows, [1, 1, 1]);
ok('callers at the same moment share one load');
assert.equal(await remember('k', { version: 1, ttl: 1000 }, load), 1);
ok('a later caller with the same version gets the kept answer');
assert.equal(await remember('k', { version: 2, ttl: 1000 }, load), 2);
ok('a new data version loads again');
assert.equal(await remember('k', { version: 2, ttl: 0 }, load), 3);
assert.equal(await remember('k', { version: 2, ttl: 0 }, load), 4);
ok('ttl 0 never keeps anything');
await new Promise((resolve) => setTimeout(resolve, 30));
assert.equal(await remember('k', { version: 2, ttl: 10 }, load), 5);
ok('an answer older than the ttl loads again');
forgetAll();
await assert.rejects(
  remember('bad', { version: 1, ttl: 1000 }, async () => Promise.reject(new Error('x'))),
);
assert.equal(await remember('bad', { version: 1, ttl: 1000 }, async () => 'fine'), 'fine');
ok('a failed load is not kept');

// ---- the shop-floor writes do not empty the catalog; an admin's changes do ----
const { SHOP_FLOOR_WRITES: floor } = await import('../../api/shared/middleware/subscription.js');
for (const path of [
  '/api/orders',
  '/api/orders/pay',
  '/api/orders/track',
  '/api/orders/payment-proof',
  '/api/payments/jazzcash/ipn/x',
  '/api/pos/sales',
  '/api/pos/sales/ab12/refund',
  '/api/pos/quote',
  '/api/pos/holds',
  '/api/pos/holds/ab12/resume',
  '/api/pos/shift/open',
])
  assert.ok(floor.test(path), `${path} is a shop-floor write`);
for (const path of [
  '/api/admin/products',
  '/api/admin/orders/ab12/status',
  '/api/admin/discounts',
  '/api/branch/stock',
  '/api/stock/adjust',
  '/api/orders/ab12',
  '/api/admin/pos/cashiers',
])
  assert.ok(!floor.test(path), `${path} still moves the data version`);
ok('checkout, paying and the till do not move the data version; admin changes do');

// ---- 2. a running store ----
const arg = (key, data) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? data;
const base = arg('url', 'http://localhost:8799').replace(/\/$/, '');
const jsonHeaders = { origin: base, 'content-type': 'application/json' };
const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { ...jsonHeaders, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    version: res.headers.get('x-data-version'),
    q: Number(res.headers.get('x-db-queries')),
    json: await res.json().catch(() => null),
  };
};
let up = true;
try {
  jsonHeaders['x-app-token'] = (
    await (await fetch(`${base}/api/app-token`, { method: 'POST', headers: jsonHeaders })).json()
  ).token;
} catch {
  up = false;
}
if (!up || !jsonHeaders['x-app-token']) {
  console.log(
    `  (no store at ${base}: skipped the live checks; start one with node tests/e2e/run.mjs --serve)`,
  );
  process.exit(0);
}
const admin = (
  await call('POST', '/auth/login', {
    body: { email: 'admin@moonloom.pk', password: 'ChangeMe123!' },
  })
).json;
assert.ok(admin?.token, 'sign in as the test admin');
const adminToken = admin.token;

await call('GET', '/categories'); // warm
const warm = await call('GET', '/categories');
assert.equal(warm.q, 1);
ok('a repeated read costs one database round trip');

const name = `Cache check ${Date.now()}`;
const made = await call('POST', '/admin/categories', { token: adminToken, body: { name } });
assert.equal(made.status, 201, JSON.stringify(made.json));
const seen = await call('GET', '/categories');
assert.ok(
  seen.json.items.some((item) => item.name === name),
  'the new category shows at once',
);
assert.notEqual(seen.version, warm.version);
ok('a category added by the admin shows in the next read');

const renamed = `${name} renamed`;
await call('PUT', `/admin/categories/${made.json.category.id}`, {
  token: adminToken,
  body: { name: renamed },
});
assert.ok((await call('GET', '/categories')).json.items.some((item) => item.name === renamed));
ok('a rename shows in the next read');

const v0 = (await call('GET', '/categories')).version;
const prods = (await call('GET', '/products?limit=1')).json;
if (prods.items[0])
  await call('POST', `/products/${prods.items[0].slug}/view`, {
    body: { visitor: 'cachetest0123456789abc' },
  });
await call('POST', '/cart/quote', { body: { items: [] } });
assert.equal((await call('GET', '/categories')).version, v0);
ok('page views and quotes leave the data version alone');

await call('DELETE', `/admin/categories/${made.json.category.id}`, { token: adminToken });
assert.ok(!(await call('GET', '/categories')).json.items.some((item) => item.name === renamed));
ok('a deleted category is gone from the next read');
console.log('\nCache checks passed.');
