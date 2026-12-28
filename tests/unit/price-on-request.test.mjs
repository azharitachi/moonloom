// "Contact for price": a product (or one variant) without a price. It is shown, never charged, and cannot be ordered.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseProduct } from '../../api/admin/services/products/input.js';
import { shopperView } from '../../api/shared/services/products/launch.js';
import { priceLines } from '../../api/shared/services/orders/pricing.js';
import * as migrations from '../../scripts/lib/migrations.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

// ---- the admin form ----
const base = { category_id: 'c1', name: 'Gold ring', is_active: 1 };
const whole = parseProduct({ ...base, price_on_request: true, price: '', compare_at_price: 900 });
assert.equal(whole.price_on_request, 1);
assert.equal(whole.price, 0);
assert.equal(whole.compare_at_price, null);
assert.equal(whole.variants[0].price_on_request, 0);
ok(
  'a product on request needs no price and keeps none, and its variants are not marked one by one',
);

assert.throws(() => parseProduct({ ...base, price: '' }), /Price/);
ok('a normal product still needs a price');

const mixed = parseProduct({
  ...base,
  price: 500,
  variants: [
    { size: 'S', stock: 1 },
    { size: 'XL', stock: 1, price_on_request: true, price: 900 },
  ],
});
assert.equal(mixed.price_on_request, 0);
assert.deepEqual(
  mixed.variants.map((item) => [item.price_on_request, item.price]),
  [
    [0, null],
    [1, null],
  ],
);
ok('one variant can be on request while the others have a price');

// ---- what a shopper is told ----
const priced = (extra = {}) => ({
  id: 'p',
  price: 500,
  compare_at_price: 700,
  total_stock: 0,
  launch: null,
  deal: { badge: 'x' },
  bundles: [{ id: 'b' }],
  variants: [
    { id: 'v1', price: null, stock: 0, price_on_request: false },
    { id: 'v2', price: 900, stock: 0, price_on_request: true },
  ],
  ...extra,
});
const some = shopperView(priced());
assert.equal(some.price_on_request, false);
assert.equal(some.price, 500);
assert.equal(some.variants[1].price, null);
assert.equal(some.variants[1].price_on_request, true);
assert.ok(some.variants[1].stock > 0, 'a variant on request is never shown as sold out');
ok('shoppers get no price for a variant on request, and the rest keep theirs');

const all = shopperView(priced({ price_on_request: true }));
assert.equal(all.price, null);
assert.equal(all.compare_at_price, null);
assert.equal(all.deal, null);
assert.deepEqual(all.bundles, []);
assert.ok(all.variants.every((item) => item.price === null && item.price_on_request));
ok('a whole product on request shows no price, deal or bundle');

// ---- the order is refused ----
const database = new DatabaseSync(':memory:');
for (const file of migrations.load()) database.exec(file.sql);
const db = {
  all: async (sql, params = []) => database.prepare(sql).all(...params),
  first: async (sql, params = []) => database.prepare(sql).get(...params),
  run: async (sql, params = []) => database.prepare(sql).run(...params),
};
database.exec(`INSERT INTO categories (id, name, slug, is_active, sort_order) VALUES ('c1', 'Rings', 'rings', 1, 0);
INSERT INTO products (id, category_id, name, slug, price, price_on_request, is_active, created_at) VALUES ('pa', 'c1', 'Ask', 'ask', 0, 1, 1, 'x'), ('pb', 'c1', 'Buy', 'buy', 500, 0, 1, 'x');
INSERT INTO product_variants (id, product_id, size, color, stock, price, price_on_request) VALUES ('va', 'pa', 'Standard', 'Standard', 5, NULL, 0), ('vb', 'pb', 'Standard', 'Standard', 5, NULL, 0);`);
await assert.rejects(priceLines(db, [{ variantId: 'va', qty: 1 }]), /contact the store/);
const fine = await priceLines(db, [{ variantId: 'vb', qty: 2 }]);
assert.equal(fine.subtotal, 1000);
const preview = await priceLines(db, [{ variantId: 'va', qty: 1 }], { strict: false });
assert.deepEqual(preview.problems, [{ variantId: 'va', reason: 'quote' }]);
ok('checkout refuses a product with no price, whatever the browser sends');

console.log(`${count} checks passed`);
