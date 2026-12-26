// Flash-sale load test: many shoppers try to buy the same few items at the same moment.
//
//   node tests/e2e/run.mjs --serve            (in one terminal: an empty test store on http://localhost:8799)
//   node tests/load/flash-sale.mjs            (in another)
//   node tests/load/flash-sale.mjs --stock=20 --buyers=200 --url=http://localhost:8799
//
// What it proves (exit code 1 when any of these fails):
//   1. never oversold: as many orders are saved as there was stock, never more, and stock ends at 0, not below
//   2. the shoppers who lose get a clear answer ("Only 0 left"), never a server error (5xx) or a timeout
//   3. the shop stays readable while the checkouts run (a browsing shopper still gets the catalogue)
//   4. checkout answers within a time budget (--p95, in milliseconds)
// It only talks to the store through its public and admin API, the same calls the browser makes.
import { helpIfAsked } from '../../scripts/lib/help.mjs';

helpIfAsked(import.meta.url);

const arg = (key, fallback) =>
  process.argv.find((item) => item.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback;
const base = arg('url', 'http://localhost:8799').replace(/\/$/, '');
const STOCK = Number(arg('stock', 20)); // pieces of the hot product
const BUYERS = Number(arg('buyers', 120)); // shoppers who each want one, all at once
const BUDGET_P95 = Number(arg('p95', 8000)); // checkout answer time (ms) that 95 in 100 shoppers must stay under
const EMAIL = arg('email', process.env.ADMIN_EMAIL || 'admin@moonloom.pk');
const PASSWORD = arg('password', process.env.ADMIN_PASSWORD || 'ChangeMe123!');

let failed = 0;
const ok = (good, message) => {
  console.log(`  ${good ? '✓' : '✗'} ${message}`);
  if (!good) failed++;
};
const headers = { origin: base, 'content-type': 'application/json' };
const call = async (method, path, { token, body, extra } = {}) => {
  const started = performance.now();
  try {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
    return {
      status: res.status,
      ms: performance.now() - started,
      json: await res.json().catch(() => null),
    };
  } catch (error) {
    return { status: 0, ms: performance.now() - started, json: { error: error.message } }; // no answer
  }
};
const percentile = (list, share) => {
  const sorted = [...list].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] || 0;
};

// ---- set up: a product with a little stock ----------------------------------------------------------------------------------------
try {
  headers['x-app-token'] = (
    await (await fetch(`${base}/api/app-token`, { method: 'POST', headers })).json()
  ).token;
} catch {
  console.log(`  (no store at ${base}: start one with  node tests/e2e/run.mjs --serve)`);
  process.exit(1);
}
const login = await call('POST', '/auth/login', { body: { email: EMAIL, password: PASSWORD } });
if (!login.json?.token) {
  console.log(`  ✗ cannot sign in as ${EMAIL}: ${JSON.stringify(login.json)}`);
  process.exit(1);
}
const token = login.json.token;
const run = Date.now();
const category = await call('POST', '/admin/categories', { token, body: { name: `Flash ${run}` } });
const product = await call('POST', '/admin/products', {
  token,
  body: {
    category_id: category.json?.category?.id,
    name: `Flash sale item ${run}`,
    price: 1999,
    is_active: true,
    images: [],
    variants: [{ size: 'Standard', color: 'Standard', stock: STOCK, price: '' }],
  },
});
const productId = product.json?.product?.id;
const detail = await call('GET', `/admin/products/${productId}`, { token });
const variantId = detail.json?.product?.variants?.[0]?.id;
if (!variantId) {
  console.log(`  ✗ could not create the product: ${JSON.stringify(product.json)}`);
  process.exit(1);
}
console.log(
  `\nFlash sale: ${BUYERS} shoppers, ${STOCK} in stock, all buying at the same moment (${base})`,
);

// ---- the rush ---------------------------------------------------------------------------------------------------------------------
// Each shopper has their own address on the network (the hourly per-address limit is switched off in the test store).
const order = (index) =>
  call('POST', '/orders', {
    extra: { 'x-forwarded-for': `10.${(index >> 8) & 255}.${index & 255}.1` },
    body: {
      customer: {
        name: `Shopper ${index}`,
        email: `shopper${index}-${run}@example.com`,
        phone: '03001234567',
      },
      shipping: { address: `House ${index}, Street 5`, city: 'Lahore' },
      paymentMethod: 'cod',
      items: [{ variantId, qty: 1 }],
    },
  });
// while the rush is on, someone is just browsing
const browsing = [];
const browse = setInterval(() => browsing.push(call('GET', '/products?limit=12')), 100);
const began = performance.now();
const answers = await Promise.all(Array.from({ length: BUYERS }, (_, index) => order(index)));
const seconds = (performance.now() - began) / 1000;
clearInterval(browse);
const reads = await Promise.all(browsing);

const placed = answers.filter((answer) => answer.status === 201);
const refused = answers.filter((answer) => answer.status >= 400 && answer.status < 500);
const broken = answers.filter((answer) => answer.status === 0 || answer.status >= 500);
const times = answers.map((answer) => answer.ms);
console.log(
  `  ${BUYERS} checkouts in ${seconds.toFixed(1)} s (${(BUYERS / seconds).toFixed(0)} per second): ` +
    `${placed.length} placed, ${refused.length} told it is sold out, ${broken.length} errors`,
);
console.log(
  `  checkout time: median ${percentile(times, 0.5).toFixed(0)} ms, 95th ${percentile(times, 0.95).toFixed(0)} ms, slowest ${Math.max(...times).toFixed(0)} ms`,
);

// ---- what must be true afterwards -------------------------------------------------------------------------------------------------
const expected = Math.min(STOCK, BUYERS);
ok(
  placed.length === expected,
  `exactly ${expected} orders were placed (got ${placed.length}): nothing oversold, nothing wasted`,
);
const after = await call('GET', `/admin/products/${productId}`, { token });
const left = after.json?.product?.variants?.[0]?.stock;
ok(
  left === Math.max(0, STOCK - BUYERS),
  `stock ends at ${Math.max(0, STOCK - BUYERS)}, not below zero (is ${left})`,
);
let savedCount = 0;
for (let page = 1; page <= Math.ceil(BUYERS / 50) + 2; page++) {
  const list =
    (await call('GET', `/admin/orders?limit=50&page=${page}`, { token })).json?.items || [];
  savedCount += list.filter((item) => String(item.email).includes(`-${run}@`)).length;
  if (list.length < 50) break;
}
ok(
  savedCount === placed.length,
  `the admin lists ${placed.length} orders for this sale (lists ${savedCount})`,
);
const numbers = placed.map((answer) => answer.json?.order?.order_number);
ok(new Set(numbers).size === numbers.length, 'every order has its own order number');
ok(
  broken.length === 0,
  `no shopper got a server error or a timeout (${broken.length})${broken[0] ? `: ${JSON.stringify(broken[0].json).slice(0, 120)}` : ''}`,
);
ok(
  refused.every((answer) =>
    /Only \d+ left|out of stock|sold out/i.test(JSON.stringify(answer.json)),
  ),
  `shoppers who lost were told why${refused[0] ? ` ("${(refused[0].json?.error || refused[0].json?.message || '').slice(0, 60)}")` : ''}`,
);
const readOk = reads.filter((read) => read.status === 200).length;
ok(
  readOk === reads.length,
  `browsing stayed available during the rush (${readOk} of ${reads.length} page loads answered)`,
);
ok(percentile(times, 0.95) <= BUDGET_P95, `95 in 100 checkouts answered within ${BUDGET_P95} ms`);

// ---- clean up the product so the run can be repeated -------------------------------------------------------------------------------
await call('DELETE', `/admin/products/${productId}`, { token });
console.log(failed ? `\n${failed} check(s) failed` : '\nThe store held up.');
process.exit(failed ? 1 : 0);
