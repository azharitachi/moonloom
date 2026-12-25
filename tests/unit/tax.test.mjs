// Unit tests for the sales tax sums and for how the Console turns a choice into a saved setting.
import assert from 'node:assert/strict';
import {
  compute,
  assess,
  shape,
  authorityOf,
  PROVINCES,
} from '../../api/shared/services/tax/index.js';
import { taxFrom } from '../../scripts/lib/ops/index.mjs';
import { parseRate } from '../../api/admin/services/importer/tax.js';

let count = 0;
const callback = (name, fn) => {
  fn();
  count += 1;
  console.log(`  ok  ${name}`);
};

const cfg = (options = {}) =>
  shape({ mode: 'provincial', province: 'punjab', rate: 16, prices_include_tax: 0, ...options });

callback('every province has an authority and a rate', () => {
  for (const [id, value] of Object.entries(PROVINCES)) {
    assert.ok(value.authority && value.name && value.rate > 0, id);
    assert.equal(authorityOf('provincial', id), value);
  }
  assert.equal(authorityOf('federal').rate, 18);
  assert.equal(authorityOf('none'), null);
});

callback('no tax mode adds nothing', () => {
  const currentCompute = compute(shape(null), [{ amount: 1000 }]);
  assert.deepEqual([currentCompute.tax, currentCompute.added], [0, 0]);
});

callback('tax added on top: 16% of 2,000 is 320 and is added to the total', () => {
  const currentCompute = compute(cfg(), [{ amount: 2000 }]);
  assert.equal(currentCompute.tax, 320);
  assert.equal(currentCompute.added, 320);
});

callback('tax inside the price: 1,160 at 16% holds 160 and adds nothing', () => {
  const currentCompute = compute(cfg({ prices_include_tax: 1 }), [{ amount: 1160 }]);
  assert.equal(currentCompute.tax, 160);
  assert.equal(currentCompute.added, 0);
});

callback('a product rate beats the store rate; 0 means exempt', () => {
  const currentCompute = compute(cfg(), [
    { amount: 1000, rate: 0 },
    { amount: 1000 },
    { amount: 1000, rate: 5 },
  ]);
  assert.deepEqual(
    currentCompute.lines.map((line) => line.tax),
    [0, 160, 50],
  );
});

callback('a discount comes off before the tax, spread over the lines', () => {
  const currentCompute = compute(cfg(), [{ amount: 1000 }, { amount: 3000 }], { discount: 400 });
  // 3,600 left: 900 + 2,700 at 16%
  assert.equal(currentCompute.tax, 576);
  assert.equal(currentCompute.lines[0].tax + currentCompute.lines[1].tax, 576);
});

callback('a discount bigger than the bill gives no negative tax', () => {
  const currentCompute = compute(cfg(), [{ amount: 500 }], { discount: 9999 });
  assert.equal(currentCompute.tax, 0);
});

callback('delivery is taxed only when the store says so', () => {
  assert.equal(compute(cfg(), [{ amount: 1000 }], { shipping: 200 }).tax, 160);
  const on = compute(cfg({ tax_shipping: 1 }), [{ amount: 1000 }], { shipping: 200 });
  assert.equal(on.shippingTax, 32);
  assert.equal(on.tax, 192);
});

callback('assess gives each line the rate that was used', () => {
  const currentAssess = assess(cfg(), [
    { price: 500, qty: 2, tax_rate: null },
    { price: 100, qty: 1, tax_rate: 0 },
  ]);
  assert.deepEqual(
    currentAssess.lines.map((line) => line.tax_rate),
    [16, 0],
  );
  assert.equal(currentAssess.tax, 160);
  assert.equal(JSON.parse(currentAssess.note).province, 'punjab');
  const off = assess(shape(null), [{ price: 500, qty: 1 }]);
  assert.equal(off.lines[0].tax_rate, null);
  assert.equal(off.note, null);
});

callback('the Console picks the standard rate for a province and keeps an edited one', () => {
  assert.equal(taxFrom({ mode: 'provincial', province: 'sindh' }, { mode: 'none' }).rate, 15);
  assert.equal(taxFrom({ mode: 'federal' }, { mode: 'none' }).rate, 18);
  const edited = { mode: 'provincial', province: 'punjab', rate: 14, includes: true };
  assert.equal(taxFrom({ mode: 'provincial', province: 'punjab' }, edited).rate, 14);
  assert.equal(taxFrom({ mode: 'provincial', province: 'kpk' }, edited).rate, 15);
  assert.equal(taxFrom({ rate: 12 }, edited).rate, 12);
  assert.equal(taxFrom({ mode: 'none' }, edited).mode, 'none');
});

callback('the Console refuses a missing province, an unknown mode and a silly rate', () => {
  assert.throws(() => taxFrom({ mode: 'provincial' }, { mode: 'none' }), /province/i);
  assert.throws(
    () => taxFrom({ mode: 'provincial', province: 'mars' }, { mode: 'none' }),
    /province/i,
  );
  assert.throws(() => taxFrom({ mode: 'vat' }, { mode: 'none' }), /none, federal or provincial/);
  assert.throws(() => taxFrom({ mode: 'federal', rate: 90 }, { mode: 'none' }), /0 and 50/);
});

callback('Excel tax_rate cells: 16, 16%, Exempt, blank and nonsense', () => {
  assert.equal(parseRate('16'), 16);
  assert.equal(parseRate('16%'), 16);
  assert.equal(parseRate(' 7.5 % '), 7.5);
  assert.equal(parseRate('Exempt'), 0);
  assert.equal(parseRate(''), undefined);
  assert.ok(Number.isNaN(parseRate('abc')));
  assert.ok(Number.isNaN(parseRate('99')));
});

console.log(`\n${count} tax tests passed`);
