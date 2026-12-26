// node tests/unit/permissions.test.mjs : what a staff member needs for each admin request, and which part of a product save needs which permission.
import assert from 'node:assert/strict';
import { clean, needed, productChanges } from '../../api/shared/lib/permissions.js';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};

ok('unknown permissions are dropped, and changing something also allows seeing it', () => {
  assert.deepEqual(clean(['products.edit_prices', 'nope.view', 'team.edit']), [
    'products.view',
    'products.edit_prices',
  ]);
  assert.deepEqual(clean(null), []);
});

ok('a page that is not listed is for the owner only', () => {
  for (const area of ['team', 'payments', 'tax', 'fbr', 'authority', 'pos', 'rx', 'clear-data'])
    assert.equal(needed('GET', `/api/admin/${area}`), null, area);
});

ok('methods map to view, edit and delete', () => {
  assert.deepEqual(needed('GET', '/api/admin/orders'), ['orders.view']);
  assert.deepEqual(needed('PUT', '/api/admin/orders/1/status'), ['orders.edit']);
  assert.deepEqual(needed('DELETE', '/api/admin/categories/1'), ['categories.delete']);
  assert.deepEqual(needed('GET', '/api/admin/subscription'), []);
});

ok('reviews: reading, hiding or showing, and deleting are separate permissions', () => {
  assert.deepEqual(needed('GET', '/api/admin/reviews'), ['reviews.view']);
  assert.deepEqual(needed('POST', '/api/admin/reviews/1/hide'), ['reviews.edit']);
  assert.deepEqual(needed('DELETE', '/api/admin/reviews/1'), ['reviews.delete']);
  assert.deepEqual(clean(['reviews.delete']), ['reviews.view', 'reviews.delete']);
});

ok('products: adding, deleting and the bulk price page have their own permission', () => {
  assert.deepEqual(needed('POST', '/api/admin/products'), ['products.add']);
  assert.deepEqual(needed('DELETE', '/api/admin/products/1'), ['products.delete']);
  assert.deepEqual(needed('POST', '/api/admin/products/prices'), ['products.edit_prices']);
  assert.ok(needed('PUT', '/api/admin/products/1').includes('products.edit_stock'));
});

ok('lists that another page reads can be read by whoever needs that page', () => {
  assert.ok(needed('GET', '/api/admin/categories').includes('products.view'));
  assert.ok(needed('GET', '/api/admin/branches').includes('orders.view'));
  assert.deepEqual(needed('POST', '/api/admin/branches'), ['branches.edit']);
});

const product = () => ({
  name: 'Kurta',
  description: 'Soft',
  category_id: 'c1',
  price: 1000,
  compare_at_price: null,
  cost_price: 600,
  is_active: true,
  is_featured: false,
  images: ['a.jpg'],
  value_ids: ['v1', 'v2'],
  launch: null,
  variants: [
    {
      id: 'a',
      size: 'M',
      color: 'Red',
      extra: {},
      sku: 'K-M',
      stock: 5,
      price: null,
      cost_price: null,
    },
    {
      id: 'b',
      size: 'L',
      color: 'Red',
      extra: {},
      sku: 'K-L',
      stock: 2,
      price: 1200,
      cost_price: null,
    },
  ],
});
const same = () => {
  const item = product();
  item.value_ids = ['v2', 'v1'];
  item.tax_rate = undefined;
  return item;
};

ok('saving without a change needs nothing', () =>
  assert.deepEqual(productChanges(product(), same()), []),
);

ok('a new price needs "update prices" only', () => {
  const after = same();
  after.price = 1100;
  assert.deepEqual(productChanges(product(), after), ['products.edit_prices']);
  const variant = same();
  variant.variants[1].price = 1300;
  assert.deepEqual(productChanges(product(), variant), ['products.edit_prices']);
});

ok('stock counts need "change stock" only', () => {
  const after = same();
  after.variants[0].stock = 9;
  assert.deepEqual(productChanges(product(), after), ['products.edit_stock']);
});

ok('adding or removing a variant needs "variants"; with stock it needs stock too', () => {
  const added = same();
  added.variants.push({ size: 'XL', color: 'Red', extra: {}, stock: 0, price: null });
  assert.deepEqual(productChanges(product(), added), ['products.edit_variants']);
  added.variants[2].stock = 4;
  assert.deepEqual(productChanges(product(), added).sort(), [
    'products.edit_stock',
    'products.edit_variants',
  ]);
  const removed = same();
  removed.variants.pop();
  assert.deepEqual(productChanges(product(), removed), ['products.edit_variants']);
});

ok('name, photos, filters and visibility need "details"', () => {
  for (const change of [
    (item) => (item.name = 'Kurta 2'),
    (item) => (item.images = ['b.jpg']),
    (item) => (item.value_ids = ['v1']),
    (item) => (item.is_active = false),
    (item) => (item.description = 'Softer'),
  ]) {
    const after = same();
    change(after);
    assert.deepEqual(productChanges(product(), after), ['products.edit_details']);
  }
});

ok('a plain product saved without its variant id is not a new variant', () => {
  const before = {
    ...product(),
    variants: [{ id: 'z', size: 'Standard', color: 'Standard', extra: {}, stock: 3, price: null }],
  };
  const after = {
    ...same(),
    variants: [{ size: 'Standard', color: 'Standard', extra: {}, stock: 3, price: null }],
  };
  assert.deepEqual(productChanges(before, after), []);
});

console.log(`${count} permission checks passed`);
