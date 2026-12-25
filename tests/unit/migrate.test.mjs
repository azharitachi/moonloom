// Checks the Shopify connector and the mapping to our sheets, against a pretend Shopify (no network, no database).
import assert from 'node:assert/strict';
import { toSheets, sizeAndColor } from '../../api/admin/services/migrate/products.js';
import { phoneOf } from '../../api/admin/services/migrate/orders.js';
import shopify, { cleanDomain } from '../../api/admin/services/migrate/sources/shopify.js';
import { TOKEN, startFakeShopify } from '../../scripts/lib/fake-shopify.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);
const fake = await startFakeShopify();
const env = { SHOPIFY_API_BASE: fake.base };
const creds = { domain: 'loom-co.myshopify.com', token: TOKEN };

assert.equal(cleanDomain('https://My-Shop.myshopify.com/admin'), 'my-shop.myshopify.com');
assert.equal(cleanDomain('my-shop'), 'my-shop.myshopify.com');
for (const bad of ['evil.com', 'http://localhost:8787', 'a.myshopify.com.evil.com', ''])
  assert.throws(() => cleanDomain(bad));
ok('only real Shopify addresses are accepted');

const text = await shopify.test(creds, env);
assert.equal(text.shop, 'Loom & Co');
assert.equal(text.currency, 'PKR');
assert.deepEqual(text.counts, { products: 3, orders: 3 });
assert.deepEqual(text.access, { products: true, orders: true, allOrders: true });
ok('the connection test reads the shop, counts and permissions');
await assert.rejects(
  shopify.test({ ...creds, token: 'wrong' }, env),
  /did not accept the access token/,
);
ok('a wrong token gives a plain message');

// products, paged
const all = [];
let cursor = null;
let pages = 0;
do {
  const products = await shopify.pages.products(creds, env, cursor, { rate: 1 });
  all.push(...products.records);
  cursor = products.next;
  pages++;
} while (cursor);
assert.equal(pages, 2);
assert.equal(all.length, 3);
ok('products arrive page by page');
const kurta = all[0];
assert.equal(kurta.category, 'Summer Kurtas', 'the "Home page" collection is not a category');
assert.equal(kurta.description, 'Soft linen kurta.\nMachine washable.');
assert.equal(kurta.images.length, 2, 'videos are left out');
assert.equal(kurta.variants.length, 3);
assert.equal(kurta.variants[0].cost, 2000);
const wallet = all[1];
assert.deepEqual(wallet.variants[0].options, {}, '"Default Title" is not a real option');
assert.equal(wallet.category, 'Accessories', 'no collection: product type is the category');
const shawl = all[2];
assert.equal(shawl.active, false, 'a draft stays hidden');
assert.equal(shawl.variants.length, 2, 'variants beyond the first 50 are fetched too');
ok('products map: collections, html, images, cost, drafts, extra variants');

assert.deepEqual(sizeAndColor({ Size: 'M', Colour: 'Blue' }), { size: 'M', color: 'Blue' });
assert.deepEqual(sizeAndColor({ Material: 'Wool', Pattern: 'Check' }), {
  size: 'Wool',
  color: 'Check',
});
assert.deepEqual(sizeAndColor({ Size: 'M', Colour: 'Blue', Fit: 'Slim' }), {
  size: 'M / Slim',
  color: 'Blue',
});
assert.deepEqual(sizeAndColor({}), { size: 'Standard', color: 'Standard' });
ok('options map to size and colour without losing a choice');

const warn = [];
const sheets = toSheets(all, { warnings: warn });
assert.equal(sheets.Categories.length, 2);
assert.equal(sheets.Products.length, 3);
assert.equal(sheets.Variants.length, 6);
assert.equal(sheets.Products[0].price, 3500);
assert.equal(sheets.Products[0].compare_at_price, 4200);
assert.equal(sheets.Variants[2].price, 3800, 'a dearer variant keeps its own price');
assert.equal(sheets.Variants[0].price, '', 'a variant at the product price has none of its own');
assert.equal(sheets.Products[2].active, 'no');
ok('products become the importer sheets');
const free = toSheets(
  [
    {
      name: 'Freebie',
      slug: 'freebie',
      category: 'X',
      images: [],
      variants: [{ price: 0, stock: 1, options: {} }],
    },
  ],
  { warnings: warn },
);
assert.equal(free.Products[0].price, 1);
assert.ok(warn.some((item) => /price of 0/.test(item.message)));
ok('a price of 0 is flagged, not silently dropped');

// orders
const orders = (await shopify.pages.orders(creds, env, null, { rate: 1 })).records;
assert.equal(orders.length, 2);
const next = await shopify.pages.orders(creds, env, 'o-2', { rate: 1 });
orders.push(...next.records);
assert.equal(orders.length, 3);
const [o1, o2, o3] = orders;
assert.equal(o1.number, '1001');
assert.equal(o1.status, 'delivered');
assert.equal(o1.payment_method, 'cod');
assert.equal(o1.address, '12 Garden Town, Block B');
assert.equal(o1.email, 'hira@example.com');
assert.equal(o1.tracking.number, 'TCS777');
assert.equal(o1.total, 6550);
assert.equal(o2.payment_method, 'bank_transfer');
assert.equal(o2.paid, true);
assert.equal(o3.status, 'cancelled');
assert.equal(o3.payment_method, 'cod', 'no payment info is treated as cash on delivery');
ok('orders map: status, payment, address, tracking, totals');
assert.equal(phoneOf('+92 300 5551234'), '03005551234');
assert.equal(phoneOf('3215550000'), '03215550000');
ok('phone numbers are written the Pakistani way');

// rate
const half = await shopify.pages.products(creds, env, null, { rate: 0.5 });
assert.equal(half.records[0].variants[0].price, 1750);
ok('a currency rate scales prices');

// only orders permission missing
const limited = await startFakeShopify({ scopes: ['read_products'] });
const lt = await shopify.test(creds, { SHOPIFY_API_BASE: limited.base });
assert.equal(lt.access.orders, false);
ok('missing order permission is reported');
await limited.close();
await fake.close();
console.log(`${count} checks passed`);
