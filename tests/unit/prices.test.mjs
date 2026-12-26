// node tests/unit/prices.test.mjs : the rules for changing many prices at once (pure planning, no store needed).
import assert from 'node:assert/strict';
import {
  planPrices,
  priceStatements,
  auditNote,
} from '../../api/admin/services/products/priceUpdate.js';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};
const rows = () => [
  {
    id: 'p1',
    variant_id: null,
    name: 'Kurta',
    variant: '',
    price: 2000,
    compare_at_price: 2500,
    cost_price: 1200,
    tba: false,
  },
  {
    id: 'p1',
    variant_id: 'v1',
    name: 'Kurta',
    variant: 'Red / M',
    price: null,
    compare_at_price: null,
    cost_price: null,
    tba: false,
  },
  {
    id: 'p1',
    variant_id: 'v2',
    name: 'Kurta',
    variant: 'Red / L',
    price: 2200,
    compare_at_price: null,
    cost_price: null,
    tba: false,
  },
  {
    id: 'p2',
    variant_id: null,
    name: 'Scarf',
    variant: '',
    price: 800,
    compare_at_price: null,
    cost_price: null,
    tba: false,
  },
  {
    id: 'p3',
    variant_id: null,
    name: 'Coming soon',
    variant: '',
    price: 0,
    compare_at_price: null,
    cost_price: null,
    tba: true,
  },
];
const plan = (changes) => planPrices(rows(), changes);

ok('a changed price is planned, an unchanged one is only counted', () => {
  const currentPlan = plan([
    { product_id: 'p1', price: 2400 },
    { product_id: 'p2', price: 800 },
  ]);
  assert.equal(currentPlan.edits.length, 1);
  assert.equal(currentPlan.counts.products, 1);
  assert.equal(currentPlan.counts.unchanged, 1);
  assert.deepEqual(currentPlan.preview, [
    {
      id: 'p1',
      variant_id: null,
      name: 'Kurta',
      variant: '',
      field: 'price',
      from: 2000,
      to: 2400,
    },
  ]);
});
ok('a field that is not sent is left alone', () => {
  const currentPlan = plan([{ product_id: 'p1', price: 2100 }]);
  assert.deepEqual(Object.keys(currentPlan.edits[0].next), ['price']);
});
ok('numbers typed as text, with commas, are understood; fractions and junk are refused', () => {
  assert.equal(plan([{ product_id: 'p2', price: '1,250' }]).edits[0].next.price, 1250);
  assert.match(plan([{ product_id: 'p2', price: '12.5' }]).errors[0].message, /whole number/);
  assert.match(plan([{ product_id: 'p2', price: 'abc' }]).errors[0].message, /whole number/);
  assert.match(plan([{ product_id: 'p2', price: 0 }]).errors[0].message, /at least 1/);
  assert.match(plan([{ product_id: 'p2', price: -5 }]).errors[0].message, /at least 1/);
  assert.match(plan([{ product_id: 'p2', price: 99999999999 }]).errors[0].message, /too large/);
});
ok('a product price cannot be emptied, but a purchase price can be cleared', () => {
  assert.match(plan([{ product_id: 'p2', price: '' }]).errors[0].message, /cannot be empty/);
  const currentPlan = plan([{ product_id: 'p1', cost_price: '' }]);
  assert.equal(currentPlan.edits[0].next.cost_price, null);
});
ok('a price before discount that is not higher than the price is cleared, with a note', () => {
  const currentPlan = plan([{ product_id: 'p1', price: 3000 }]);
  assert.equal(currentPlan.edits[0].next.compare_at_price, null);
  assert.ok(currentPlan.warnings.some((warning) => /was cleared/.test(warning.message)));
  const query = plan([{ product_id: 'p2', price: 700, compare_at_price: 900 }]);
  assert.equal(query.edits[0].next.compare_at_price, 900);
});
ok('a variant priced like its product goes back to using the product price', () => {
  const currentPlan = plan([{ product_id: 'p1', variant_id: 'v2', price: 2000 }]);
  assert.equal(currentPlan.edits[0].next.price, null);
});
ok('a variant can get its own price, or give it up', () => {
  assert.equal(
    plan([{ product_id: 'p1', variant_id: 'v1', price: 2300 }]).edits[0].next.price,
    2300,
  );
  assert.equal(plan([{ product_id: 'p1', variant_id: 'v2', price: '' }]).edits[0].next.price, null);
});
ok('a variant has no price before discount of its own', () => {
  assert.match(
    plan([{ product_id: 'p1', variant_id: 'v1', compare_at_price: 3000 }]).errors[0].message,
    /set it on the product/,
  );
});
ok(
  'unknown, repeated and "to be announced" rows are errors, and then nothing should be saved',
  () => {
    const currentPlan = plan([
      { product_id: 'zzz', price: 5 },
      { product_id: 'p2', price: 900 },
      { product_id: 'p2', price: 950 },
      { product_id: 'p3', price: 100 },
    ]);
    assert.equal(currentPlan.errors.length, 3);
    assert.match(currentPlan.errors[0].message, /not in the store/);
    assert.match(currentPlan.errors[1].message, /twice/);
    assert.match(currentPlan.errors[2].message, /to be announced/);
  },
);
ok('big drops and rises and selling below cost are warned about, not refused', () => {
  const currentPlan = plan([
    { product_id: 'p1', price: 900 },
    { product_id: 'p2', price: 2000 },
  ]);
  assert.equal(currentPlan.errors.length, 0);
  assert.ok(currentPlan.warnings.some((warning) => /drops from 2000 to 900/.test(warning.message)));
  assert.ok(currentPlan.warnings.some((warning) => /more than doubles/.test(warning.message)));
  assert.ok(
    currentPlan.warnings.some((warning) =>
      /below what it costs you \(1200\)/.test(warning.message),
    ),
  );
});
ok('the SQL touches only the changed columns, on the right table', () => {
  const currentPlan = plan([
    { product_id: 'p1', price: 2100, cost_price: 1300 },
    { product_id: 'p1', variant_id: 'v1', price: 2300 },
  ]);
  assert.deepEqual(priceStatements(currentPlan.edits), [
    ['UPDATE products SET price = ?, cost_price = ? WHERE id = ?', [2100, 1300, 'p1']],
    ['UPDATE product_variants SET price = ? WHERE id = ?', [2300, 'v1']],
  ]);
});
ok('the activity line says how many and what changed', () => {
  const note = auditNote(
    plan([
      { product_id: 'p1', price: 2400 },
      { product_id: 'p1', variant_id: 'v1', price: 2500 },
    ]),
  );
  assert.equal(note.summary, 'Updated prices of 1 product and 1 variant');
  assert.equal(note.detail['Kurta: price'], '2000 → 2400');
});
ok('nothing to change, or far too much, is refused', () => {
  assert.throws(() => planPrices(rows(), []), /nothing to change/);
  assert.throws(
    () => planPrices(rows(), Array(5001).fill({ product_id: 'p2', price: 1 })),
    /Split the file/,
  );
});
console.log(`\nprices: ${count} checks passed`);
