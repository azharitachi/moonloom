// node tests/unit/ratings.test.mjs : the score behind "Top rated", and the two rating sorts.
import assert from 'node:assert/strict';
import { ratingOf } from '../../api/storefront/services/catalog/loadCatalog.js';
import { SORTERS } from '../../api/storefront/services/catalog/cards.js';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};
const product = (name, reviews, stars, extra = {}) => ({
  name,
  is_featured: false,
  created_at: '2026-01-01',
  ...ratingOf(reviews, stars),
  ...extra,
});
const order = (key, list) => [...list].sort(SORTERS[key]).map((item) => item.name);

ok('the average is rounded to one decimal; no reviews means 0', () => {
  assert.equal(ratingOf(3, 13).rating, 4.3);
  assert.equal(ratingOf(0, 0).rating, 0);
  assert.equal(ratingOf(2, 10).review_count, 2);
});
ok('one lucky 5-star review does not beat fifty good reviews', () => {
  const lucky = product('one five', 1, 5);
  const proven = product('fifty fours', 50, 4 * 50 + 10); // 4.2 on average
  assert.deepEqual(order('top_rated', [lucky, proven]), ['fifty fours', 'one five']);
});
ok('reviewed products come before products nobody has reviewed', () => {
  const none = product('none', 0, 0);
  const mixed = product('mixed', 4, 13); // 3.25 average
  assert.deepEqual(order('top_rated', [none, mixed]), ['mixed', 'none']);
});
ok('a badly reviewed product goes below one with no reviews', () => {
  const none = product('none', 0, 0);
  const bad = product('bad', 5, 5);
  assert.deepEqual(order('top_rated', [bad, none]), ['none', 'bad']);
});
ok('most reviewed puts the product with more reviews first, then the better rated', () => {
  const many = product('many', 10, 30);
  const few = product('few', 2, 10);
  const same = product('same count better', 10, 45);
  assert.deepEqual(order('most_reviewed', [few, many, same]), ['same count better', 'many', 'few']);
});
ok('equal scores fall back to the recommended order', () => {
  const plain = product('plain', 0, 0);
  const featured = product('featured', 0, 0, { is_featured: true });
  assert.deepEqual(order('top_rated', [plain, featured]), ['featured', 'plain']);
});
console.log(`${count} rating checks passed`);
