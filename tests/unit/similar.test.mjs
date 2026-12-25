// Similar products ranking (pure): category, shared filters, price and name words; relevance gate; stable order.
import assert from 'node:assert/strict';
import { rankSimilar, tokens } from '../../api/storefront/services/catalog/similar.js';

const callback = (id, name, cat, price, extra = {}) => ({
  id,
  name,
  category_slug: cat,
  price,
  is_featured: false,
  created_at: '2026-01-01',
  upcoming: false,
  variants: [{ stock: 5 }],
  values: {},
  ...extra,
});
const set = (...value) => new Set(value);
const base = callback('a', 'Linen Kurta White', 'kurtas', 4000, {
  values: { colour: set('white'), fabric: set('linen') },
});
const list = [
  base,
  callback('b', 'Linen Kurta Blue', 'kurtas', 4200, {
    values: { colour: set('blue'), fabric: set('linen') },
  }),
  callback('c', 'Cotton Kurta White', 'kurtas', 3900, {
    values: { colour: set('white'), fabric: set('cotton') },
  }),
  callback('d', 'Leather Wallet', 'accessories', 4000), // same price, nothing else: must not appear
  callback('e', 'Linen Shawl', 'shawls', 4100, { values: { fabric: set('linen') } }),
  callback('f', 'Linen Kurta Sold Out', 'kurtas', 4000, {
    variants: [{ stock: 0 }],
    values: { colour: set('white'), fabric: set('linen') },
  }),
  callback('g', 'Linen Kurta Soon', 'kurtas', 4000, {
    upcoming: true,
    values: { colour: set('white'), fabric: set('linen') },
  }),
];
let count = 0;
const handler = (name, fn) => {
  fn();
  count += 1;
  console.log('  ok', name);
};

handler('never lists the product itself', () =>
  assert.ok(!rankSimilar(list, 'a').some((item) => item.id === 'a')),
);
handler('same category and filters rank first', () =>
  assert.deepEqual(
    rankSimilar(list, 'a')
      .slice(0, 2)
      .map((item) => item.id)
      .sort(),
    ['b', 'c'],
  ),
);
handler('a product that is only close in price is not similar', () =>
  assert.ok(!rankSimilar(list, 'a').some((item) => item.id === 'd')),
);
handler('a shared filter value or word can make another category similar', () =>
  assert.ok(rankSimilar(list, 'a').some((item) => item.id === 'e')),
);
handler('sold out and coming-soon products rank below ones you can buy', () => {
  const ids = rankSimilar(list, 'a').map((item) => item.id);
  assert.ok(ids.indexOf('c') < ids.indexOf('f'), ids.join());
  assert.ok(ids.indexOf('e') < ids.indexOf('g'), ids.join());
});
handler('the limit is respected and an unknown id gives nothing', () => {
  assert.equal(rankSimilar(list, 'a', 2).length, 2);
  assert.deepEqual(rankSimilar(list, 'zzz'), []);
});
handler('the order is stable between calls', () =>
  assert.deepEqual(
    rankSimilar(list, 'a').map((item) => item.id),
    rankSimilar([...list].reverse(), 'a').map((item) => item.id),
  ),
);
handler('name words ignore filler and short words', () =>
  assert.deepEqual([...tokens('The Set of Cotton Kurta')].sort(), ['cotton', 'kurta']),
);
console.log(`${count} passed`);
