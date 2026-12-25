// What the generator will make. The person answers five questions; everything else comes from how the store is set up.
// Pure: no network, so it is easy to test and to preview.
import { PROFILES, pickProfile, profileById } from './profiles/index.mjs';

// The five questions: label, default, and the most the system allows in one run. A store's own limits can only lower these.
export const QUESTIONS = [
  { id: 'products', label: 'How many products?', def: 20, min: 1, max: 5000 },
  {
    id: 'variants',
    label: 'How many variants can each product have?',
    def: 2,
    defTo: 4,
    min: 1,
    max: 10,
    range: true,
    hint: 'sizes, colours, packs. Products get anything from the first number to the second.',
  },
  { id: 'orders', label: 'How many online orders?', def: 30, min: 0, max: 5000 },
  { id: 'shoppers', label: 'How many shopper accounts?', def: 10, min: 1, max: 2000 },
  {
    id: 'sales',
    label: 'How many till sales?',
    def: 30,
    min: 0,
    max: 5000,
    hint: 'used when the store has a till',
  },
];
const questionsById = Object.fromEntries(QUESTIONS.map((question) => [question.id, question]));

// Everything the generator can make, in the order it makes it. `needs` = an add-on that must be on in the store.
export const FEATURES = [
  {
    id: 'catalogue',
    label: 'Categories, filters and products',
    hint: 'sizes, colours, stock, a sold-out and a hidden product',
  },
  { id: 'promotions', label: 'Promotions and coupons', hint: 'order, item and bundle deals' },
  { id: 'shoppers', label: 'Shopper accounts', hint: 'sign-up, address, wishlist' },
  {
    id: 'views',
    label: 'Product views',
    hint: 'shoppers browsing, so "People who viewed this also viewed" and "Similar products" have something to show',
  },
  {
    id: 'branches',
    label: 'Branches',
    hint: 'with their own stock and managers',
    needs: 'branches',
  },
  {
    id: 'warehouses',
    label: 'Warehouses and stock',
    hint: 'deliveries, transfers, write-offs',
    needs: 'warehouses',
  },
  { id: 'loyalty', label: 'Loyalty points', hint: 'rules, earning and a manual correction' },
  {
    id: 'orders',
    label: 'Orders in every state',
    hint: 'pending to delivered, cancelled, coupon, guest, returns',
  },
  {
    id: 'till',
    label: 'Cashiers and the till',
    hint: 'shifts, cash and card sales, refunds, held carts',
    needs: 'pos',
  },
  { id: 'rx', label: 'Prescriptions', hint: 'uploads and pharmacist decisions', needs: 'rx' },
];

const whole = (number) => Math.max(0, Math.floor(Number(number) || 0));
// room left under a limit (0 = no limit)
export const room = (limit, used) =>
  Number(limit) > 0 ? Math.max(0, Number(limit) - Number(used || 0)) : Infinity;

// store: what the Console reads from the store (limits, usage, add-ons, preset). ask: { kind, products, variantsMin, variantsMax, orders, shoppers, sales }
export function makePlan(store, ask = {}) {
  const lim = store.limits || {};
  const use = store.usage || {};
  const on = {
    branches: !!store.branches?.enabled,
    pos: !!store.pos?.enabled,
    warehouses: !!store.warehouses?.enabled,
    rx: !!store.rx?.enabled,
  };
  const profile = (ask.kind && profileById(ask.kind)) || pickProfile(store.preset, on.rx); // a chosen kind wins; otherwise it follows the store's setup
  const room3 = {
    products: room(lim.maxProducts, use.products),
    categories: room(lim.maxCategories, use.categories),
    promotions: room(lim.maxPromotions, use.promotions),
  };
  const capped = [];
  const answer = (id) => {
    const query = questionsById[id];
    const typed = ask[id] === undefined || ask[id] === '' ? query.def : whole(ask[id]);
    const top = id === 'products' ? Math.min(query.max, room3.products) : query.max;
    const currentMax = Math.max(query.min, Math.min(typed, top));
    if (typed > top)
      capped.push({
        what: id,
        wanted: typed,
        allowed: top,
        why:
          id === 'products' && room3.products < query.max
            ? `the store's product limit leaves room for ${room3.products}`
            : `the most the generator makes in one run is ${query.max}`,
      });
    return currentMax;
  };
  const variantRange = (currentAsk) => {
    const { variants } = questionsById;
    const num = (value, data) => (value === undefined || value === '' ? data : whole(value));
    const lo = Math.max(
      variants.min,
      Math.min(num(currentAsk.variantsMin, variants.def), variants.max),
    );
    const hi = Math.max(lo, Math.min(num(currentAsk.variantsMax, variants.defTo), variants.max));
    return { variantsMin: lo, variantsMax: hi };
  };
  const counts = {
    products: answer('products'),
    ...variantRange(ask),
    orders: answer('orders'),
    shoppers: answer('shoppers'),
    sales: on.pos ? answer('sales') : 0,
  };
  // the rest follows the store: its add-ons, and the branch, warehouse and cashier caps set when it was configured
  const fromSetup = (enabled, max, usedNow, fallback, top) =>
    enabled ? Math.min(top, max > 0 ? Math.max(0, max - (usedNow || 0)) : fallback) : 0;
  counts.categories = Math.min(
    Math.max(1, Math.min(profile.categories.length, Math.ceil(counts.products / 4))),
    room3.categories,
  );
  counts.promotions = Math.min(5, room3.promotions);
  counts.branches = fromSetup(on.branches, store.branches?.max, use.branches, 3, 10);
  counts.warehouses = fromSetup(on.warehouses, store.warehouses?.max, use.warehouses, 2, 5);
  counts.cashiers = fromSetup(on.pos, store.pos?.max, use.cashiers, 3, 10);
  counts.pharmacists = on.rx ? 2 : 0;

  const steps = FEATURES.map((feature) => ({
    id: feature.id,
    label: feature.label,
    hint: feature.hint,
    run: true,
    why: '',
  }));
  const off = (id, why) =>
    Object.assign(
      steps.find((step) => step.id === id),
      { run: false, why },
    );
  for (const feature of FEATURES)
    if (feature.needs && !on[feature.needs])
      off(feature.id, 'this add-on is switched off for the store');
  const hasProducts = (counts.products > 0 && room3.products > 0) || Number(use.products) > 0;
  if (room3.products === 0 && !Number(use.products))
    off('catalogue', 'the product limit leaves no room');
  else if (room3.products === 0) off('catalogue', 'the product limit is already used up');
  if (counts.promotions === 0) off('promotions', 'the promotion limit is used up');
  if (!hasProducts)
    for (const id of ['orders', 'till', 'rx', 'views'])
      if (steps.find((step) => step.id === id).run) off(id, 'there are no products to use');

  // what the store setup decided, for the screen to show
  const derived = [
    { label: 'Categories', value: counts.categories },
    { label: 'Promotions', value: counts.promotions },
    ...(on.branches ? [{ label: 'Branches', value: counts.branches }] : []),
    ...(on.warehouses ? [{ label: 'Warehouses', value: counts.warehouses }] : []),
    ...(on.pos ? [{ label: 'Cashiers', value: counts.cashiers }] : []),
    ...(on.rx ? [{ label: 'Pharmacists', value: counts.pharmacists }] : []),
  ];
  const max = {
    products: Math.min(questionsById.products.max, room3.products),
    variants: questionsById.variants.max,
    orders: questionsById.orders.max,
    shoppers: questionsById.shoppers.max,
    sales: questionsById.sales.max,
  };
  return {
    profile: { id: profile.id, label: profile.label },
    counts,
    max,
    capped,
    steps,
    on,
    derived,
  };
}

export const profileList = () =>
  PROFILES.map((profile) => ({ id: profile.id, label: profile.label }));
