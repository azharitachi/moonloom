// The test-data generator's plan (pure): volumes, store limits, add-ons that are off, features left out.
import assert from 'node:assert/strict';
import { share } from '../../scripts/gen/stock.mjs';
import { chunk } from '../../api/storefront/lib/chunk.js';
import { makePng } from '../../scripts/gen/pictures.mjs';
import { buildCatalogue, variantsOf } from '../../scripts/gen/catalogue.mjs';
import {
  PROFILES,
  checkProfile,
  pickProfile,
  profileById,
} from '../../scripts/gen/profiles/index.mjs';
import { FEATURES, QUESTIONS, makePlan, room } from '../../scripts/gen/plan.mjs';

let count = 0;
const callback = (name, fn) => {
  fn();
  count++;
  console.log(`  ✓ ${name}`);
};
const store = (over = {}) => ({
  limits: { maxProducts: 0, maxCategories: 0, maxPromotions: 0 },
  usage: { products: 0, categories: 0, promotions: 0 },
  branches: { enabled: false, max: 0 },
  pos: { enabled: false, max: 0 },
  warehouses: { enabled: false, max: 0 },
  rx: { enabled: false },
  ...over,
});

callback('room: 0 means unlimited, otherwise what is left', () => {
  assert.equal(room(0, 50), Infinity);
  assert.equal(room(20, 5), 15);
  assert.equal(room(20, 25), 0);
});
callback('five questions, each with a range', () => {
  assert.deepEqual(
    QUESTIONS.map((question) => question.id),
    ['products', 'variants', 'orders', 'shoppers', 'sales'],
  );
  const value = QUESTIONS.find((question) => question.id === 'variants');
  assert.equal(value.min, 1);
  assert.equal(value.max, 10);
  assert.equal(QUESTIONS.find((question) => question.id === 'products').max, 5000);
});
callback('typed answers are used; blanks take the default', () => {
  const plan = makePlan(store(), {
    products: 12,
    variantsMin: 4,
    variantsMax: 4,
    orders: 7,
    shoppers: 5,
    sales: 9,
  });
  assert.deepEqual(
    [plan.counts.products, plan.counts.variantsMin, plan.counts.orders, plan.counts.shoppers],
    [12, 4, 7, 5],
  );
  const currentPlan = makePlan(store(), {});
  assert.equal(currentPlan.counts.products, 20);
  assert.equal(makePlan(store(), { products: '' }).counts.products, 20);
});
callback('variants are kept between 1 and 10; others to their maximum', () => {
  const lo = makePlan(store(), { variantsMin: 0, variantsMax: 0 }).counts;
  assert.deepEqual([lo.variantsMin, lo.variantsMax], [1, 1]);
  const hi = makePlan(store(), { variantsMin: 99, variantsMax: 99 }).counts;
  assert.deepEqual([hi.variantsMin, hi.variantsMax], [10, 10]);
  const flip = makePlan(store(), { variantsMin: 5, variantsMax: 2 }).counts;
  assert.ok(flip.variantsMax >= flip.variantsMin, 'the top is never below the bottom');
  const dflt = makePlan(store(), {}).counts;
  assert.deepEqual([dflt.variantsMin, dflt.variantsMax], [2, 4]);
  const big = makePlan(store(), { products: 20000, orders: 99999 });
  assert.equal(big.counts.products, 5000);
  assert.equal(big.counts.orders, 5000);
  assert.ok(big.capped.some((item) => item.what === 'products' && item.allowed === 5000));
  assert.equal(makePlan(store(), { shoppers: 0 }).counts.shoppers, 1);
});
callback('the store product limit lowers the maximum, counting what it has', () => {
  const plan = makePlan(
    store({
      limits: { maxProducts: 300, maxCategories: 0, maxPromotions: 0 },
      usage: { products: 100, categories: 0, promotions: 0 },
    }),
    { products: 4000 },
  );
  assert.equal(plan.max.products, 200);
  assert.equal(plan.counts.products, 200);
  assert.match(plan.capped[0].why, /limit/);
});
callback('branches, warehouses and cashiers come from the store setup, not from the person', () => {
  const plan = makePlan(
    store({
      branches: { enabled: true, max: 4 },
      warehouses: { enabled: true, max: 2 },
      pos: { enabled: true, max: 6 },
      usage: { branches: 1, cashiers: 2, warehouses: 0 },
    }),
    {},
  );
  assert.equal(plan.counts.branches, 3);
  assert.equal(plan.counts.warehouses, 2);
  assert.equal(plan.counts.cashiers, 4);
  const open = makePlan(
    store({ branches: { enabled: true, max: 0 }, pos: { enabled: true, max: 0 } }),
    {},
  );
  assert.equal(open.counts.branches, 3);
  assert.equal(open.counts.cashiers, 3);
});
callback('add-ons that are off are left out with the reason; the till question disappears', () => {
  const plan = makePlan(store(), { sales: 50 });
  for (const id of ['branches', 'warehouses', 'till', 'rx']) {
    assert.equal(plan.steps.find((step) => step.id === id).run, false, id);
    assert.match(plan.steps.find((step) => step.id === id).why, /switched off/);
  }
  assert.equal(plan.counts.sales, 0);
  assert.equal(plan.counts.cashiers, 0);
});
callback('a full limit turns off only what needs room, and says so', () => {
  const plan = makePlan(
    store({
      limits: { maxProducts: 5, maxCategories: 0, maxPromotions: 3 },
      usage: { products: 5, categories: 0, promotions: 3 },
      pos: { enabled: true, max: 2 },
    }),
    {},
  );
  assert.equal(plan.steps.find((step) => step.id === 'catalogue').run, false);
  assert.equal(plan.steps.find((step) => step.id === 'promotions').run, false);
  assert.equal(plan.steps.find((step) => step.id === 'orders').run, true); // it has products already
});
callback('every feature appears once, in dependency order', () => {
  const ids = FEATURES.map((feature) => feature.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(
    ids.indexOf('branches') < ids.indexOf('orders') &&
      ids.indexOf('catalogue') < ids.indexOf('orders'),
  );
  assert.ok(ids.indexOf('shoppers') < ids.indexOf('orders'));
});
callback('a chosen kind of store overrides the one from the setup', () => {
  const plan = makePlan(store({ preset: 'fashion' }), { kind: 'electronics' });
  assert.equal(plan.profile.id, 'electronics');
  assert.equal(makePlan(store({ preset: 'fashion' }), { kind: 'nonsense' }).profile.id, 'fashion');
});
callback('product pictures are real, small PNGs', () => {
  const png = makePng([10, 20, 30], 24);
  assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.ok(
    `data:image/png;base64,${png.toString('base64')}`.length <= 480,
    'fits the address limit',
  );
});
callback(
  'stock is split unevenly: low items in one place, and now and then a place has none',
  () => {
    assert.deepEqual([share(3, 0, 3, 1), share(3, 1, 3, 1), share(3, 2, 3, 1)], [3, 0, 0]);
    assert.equal(share(0, 0, 2, 1), 0);
    assert.equal(share(50, 0, 1, 1), 50);
    assert.ok(share(60, 0, 3, 1) > share(60, 1, 3, 1), 'the first place holds the most');
    assert.equal(share(60, 2, 3, 7), 0, 'one place has none of every eighth item');
    assert.equal(chunk([1, 2, 3, 4, 5], 2).length, 3);
  },
);
callback('the screen can list what the setup decided', () => {
  const plan = makePlan(store({ preset: 'grocery', branches: { enabled: true, max: 2 } }), {});
  assert.equal(plan.profile.id, 'grocery');
  assert.ok(plan.derived.some((item) => item.label === 'Branches' && item.value === 2));
});
callback('products take every variant count in the range', () => {
  const catalogue = buildCatalogue(profileById('fashion'), {
    categories: 3,
    products: 12,
    tag: 'r',
    variants: { min: 2, max: 5 },
  });
  const sizes = catalogue.flatMap((item) => item.products).map((item) => item.opts.length);
  assert.deepEqual([...new Set(sizes)].sort(), [2, 3, 4, 5]);
  assert.ok(sizes.every((size) => size >= 2 && size <= 5));
});
callback('each product gets exactly the number of variants asked for', () => {
  for (const id of ['fashion', 'pharmacy', 'luxury']) {
    for (const item of [1, 2, 5, 10]) {
      const catalogue = buildCatalogue(profileById(id), {
        categories: 3,
        products: 12,
        tag: 'v',
        variants: item,
      });
      for (const entry of catalogue.flatMap((element) => element.products)) {
        assert.equal(entry.opts.length, item, `${id} ${entry.name} wants ${item}`);
        assert.equal(new Set(entry.opts.map((opt) => opt.join('|'))).size, item, 'all different');
      }
    }
  }
  assert.deepEqual(
    variantsOf(
      {
        opts: [
          ['S', 'Black'],
          ['M', 'Black'],
        ],
      },
      1,
    ),
    [['S', 'Black']],
  );
});
callback('every store type has a well-formed catalogue', () => {
  for (const profile of PROFILES) assert.deepEqual(checkProfile(profile), [], profile.id);
  assert.ok(PROFILES.length >= 10);
});
callback('the profile follows the store look; a pharmacy when prescriptions are on', () => {
  assert.equal(pickProfile('fashion', false).id, 'fashion');
  assert.equal(pickProfile('grocery', false).id, 'grocery');
  assert.equal(pickProfile('general', true).id, 'pharmacy');
  assert.equal(pickProfile('general', false).id, 'general');
  assert.equal(pickProfile('fashion', true).id, 'fashion');
  assert.equal(pickProfile('nonsense', false).id, 'general');
  assert.equal(makePlan(store({ preset: 'sports' }), {}).profile.id, 'sports');
  assert.equal(makePlan(store({ rx: { enabled: true } }), {}).profile.id, 'pharmacy');
});
callback('a clothing store gets clothes, a pharmacy gets medicines', () => {
  const names = (id, number) =>
    buildCatalogue(profileById(id), { categories: 3, products: number, tag: 'ab12', rx: true })
      .flatMap((item) => item.products.map((product) => product.name))
      .join(' | ');
  assert.match(names('fashion', 8), /Pajama|Hoodie|Robe/);
  assert.doesNotMatch(names('fashion', 8), /Tablet|Syrup|Capsule/);
  assert.match(names('pharmacy', 8), /Tablet|Syrup|Capsule|mg/);
  assert.doesNotMatch(names('pharmacy', 8), /Pajama|Sofa|Laptop/);
  assert.match(names('electronics', 8), /Smartphone|Earbuds|Charger/);
});
callback('the catalogue honours counts, spreads over categories, and tags every name', () => {
  const catalogue = buildCatalogue(profileById('home'), {
    categories: 3,
    products: 8,
    tag: 'zz99',
  });
  assert.equal(catalogue.length, 3);
  assert.equal(
    catalogue.reduce((total, item) => total + item.products.length, 0),
    8,
  );
  assert.ok(catalogue.every((item) => item.products.length >= 2 && item.name.includes('zz99')));
  assert.ok(
    catalogue.flatMap((item) => item.products).every((item) => item.name.endsWith('(zz99)')),
  );
});
callback('more products than the price list: names stay unique', () => {
  const catalogue = buildCatalogue(profileById('kids'), { categories: 2, products: 40, tag: 'q1' });
  const all = catalogue.flatMap((item) => item.products.map((product) => product.name));
  assert.equal(all.length, 40);
  assert.equal(new Set(all).size, 40);
});
callback(
  'prescription items only appear when the store has prescriptions on, and always at least one then',
  () => {
    const on = buildCatalogue(profileById('pharmacy'), {
      categories: 3,
      products: 6,
      tag: 'r1',
      rx: true,
    }).flatMap((item) => item.products);
    assert.ok(on.some((item) => item.rx));
    const off = buildCatalogue(profileById('pharmacy'), {
      categories: 5,
      products: 25,
      tag: 'r2',
      rx: false,
    }).flatMap((item) => item.products);
    assert.ok(!off.some((item) => item.rx));
    const shirt = buildCatalogue(profileById('fashion'), {
      categories: 3,
      products: 6,
      tag: 'r3',
      rx: true,
    }).flatMap((item) => item.products);
    assert.equal(shirt.filter((item) => item.rx).length, 1); // one medicine added to a clothing store that has prescriptions on
  },
);
callback('some products are sold out or hidden, so those states get tested too', () => {
  const all = buildCatalogue(profileById('general'), {
    categories: 4,
    products: 20,
    tag: 'x',
    rx: false,
  }).flatMap((item) => item.products);
  assert.ok(all.some((item) => item.soldOut) && all.some((item) => item.hidden));
});
console.log(`${count} generator plan checks passed`);
