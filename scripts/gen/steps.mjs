// One function per feature. Each makes its data through the store's own API and returns a short note (or { skipped: 'why' }).
import { randomBytes } from 'node:crypto';
import { pictures } from './pictures.mjs';
import * as stock from './stock.mjs';
import { must, samplePrescription } from '../demo/lib.mjs';

import { buildCatalogue } from './catalogue.mjs';
import { GEN_MAIL, GEN_PASSWORDS as PW } from './constants.mjs';

const uid = () => randomBytes(6).toString('hex');
const isLimit = (put) =>
  put.status === 403 && /limit/i.test(`${put.json?.details?.code || ''} ${put.json?.error || ''}`);

const FIRST = [
  'Sara',
  'Ali',
  'Hina',
  'Bilal',
  'Noor',
  'Usman',
  'Maryam',
  'Hamza',
  'Ayesha',
  'Zain',
  'Fatima',
  'Omar',
];
const LAST = ['Khan', 'Raza', 'Farooq', 'Haider', 'Malik', 'Sheikh', 'Butt', 'Qureshi'];
const person = (index) => `${FIRST[index % FIRST.length]} ${LAST[(index * 3 + 1) % LAST.length]}`;
const LAHORE = { lat: 31.52, lng: 74.35 };
const AREAS = ['Gulberg', 'DHA', 'Johar Town', 'Model Town', 'Bahria Town', 'Garden Town'];

// products made in this run, or (when catalogue was not selected) the store's existing active ones
async function products(ctx) {
  if (ctx.products.length) return ctx.products;
  const list = must(
    await ctx.admin('GET', '/admin/products?limit=30&page=1'),
    'products',
  ).items.filter((item) => item.is_active !== false && !item.rx_required);
  for (const item of list.slice(0, 20)) {
    const full = must(await ctx.admin('GET', `/admin/products/${item.id}`), 'product').product;
    if (full.variants?.length) ctx.products.push(full);
  }
  return ctx.products;
}
const buyable = (ctx) =>
  ctx.products.filter(
    (product) =>
      product.is_active !== false &&
      !product.rx_required &&
      product.variants?.some((variant) => variant.stock > 0),
  );
// With branches or warehouses on, stock cannot be typed into a product: it arrives by receipts. So read the real numbers back.
async function refreshStock(ctx) {
  if (!ctx.flags.branches && !ctx.flags.warehouses) return;
  for (const [key, value] of ctx.products.entries()) {
    const admin = await ctx.admin('GET', `/admin/products/${value.id}`);
    if (admin.ok) ctx.products[key] = admin.json.product;
  }
}
// Hands out variants round-robin and counts what is left, so a big run spreads over every product instead of draining the first one.
// With branches on, each branch holds only a share of the stock, so only that share is counted on.
function seller(ctx) {
  if (ctx.seller) return ctx.seller;
  const share = ctx.flags.branches ? Math.max(1, Math.min(3, ctx.branches.length || 3)) : 1;
  const all = buyable(ctx).flatMap((item) =>
    item.variants
      .filter((variant) => variant.stock > 0)
      .map((variant) => ({ v: variant, left: Math.floor(variant.stock / share) })),
  );
  let at = 0;
  ctx.seller = {
    size: all.length,
    next(qty = 1, avoid = []) {
      for (let thirdIndex = 0; thirdIndex < all.length; thirdIndex++) {
        const error = all[(at + thirdIndex) % all.length];
        if (error.left >= qty && !avoid.includes(error.v.id)) {
          error.left -= qty;
          at = (at + thirdIndex + 1) % all.length;
          return error.v;
        }
      }
      return null;
    },
  };
  return ctx.seller;
}
// Products the store already had may be short of stock for the orders and sales asked for: top the branches up first.
async function topUp(ctx) {
  if (ctx.toppedUp) return;
  ctx.toppedUp = true;
  if (!ctx.flags.branches && !ctx.flags.warehouses) return;
  const sellable = buyable(ctx).flatMap((item) => item.variants);
  const need = ctx.plan.counts.orders * 3 + (ctx.flags.pos ? ctx.plan.counts.sales * 1.5 : 0);
  const have = buyable(ctx)
    .flatMap((item) => item.variants)
    .reduce((total, item) => total + (item.stock || 0), 0);
  if (!sellable.length || have >= need * 1.6) return;
  const floor = Math.ceil((need * 2) / sellable.length) * 3;
  const places = (
    ctx.branches.length
      ? ctx.branches
      : (await ctx.admin('GET', '/admin/branches')).json?.items || []
  )
    .slice(0, 3)
    .map((item) => ({ type: 'branch', id: item.id, name: item.name }));
  if (!places.length) return;
  for (const item of buyable(ctx))
    for (const variant of item.variants)
      ctx.planned.set(variant.id, Math.max(variant.stock || 0, floor));
  const fill = await stock.fill(ctx, places, { tag: ctx.tag });
  ctx.count('top-up stock lines', fill.lines);
  for (const error of fill.errors) ctx.warnings.push(`Stock top-up: ${error}`);
  await refreshStock(ctx);
}
const firstStocked = (product) =>
  product.variants.find((variant) => variant.stock > 0) || product.variants[0];

export const STEPS = {
  async catalogue(ctx) {
    const { tag, plan, admin, profile } = ctx;
    const built = buildCatalogue(profile, {
      categories: plan.counts.categories,
      products: plan.counts.products,
      tag,
      rx: plan.on.rx,
      variants: { min: plan.counts.variantsMin, max: plan.counts.variantsMax },
    });
    const cats = [];
    let stopped = false;
    for (const item of built) {
      const response = await admin('POST', '/admin/categories', { name: item.name });
      if (isLimit(response)) {
        ctx.warnings.push('Stopped adding categories: the limit was reached.');
        stopped = true;
        break;
      }
      const { category } = must(response, 'category');
      cats.push({ category, products: item.products });
      ctx.count('categories');
    }
    const currentAdmin = await admin('POST', '/admin/filters', {
      label: `${profile.filter.label} (gen ${tag})`,
      values: profile.filter.values.map((label) => ({ label })),
    });
    if (currentAdmin.ok) ctx.count('filters');
    else ctx.warnings.push(`Filter not made: ${currentAdmin.json?.error || currentAdmin.status}`);
    if (!cats.length && !stopped) return { skipped: 'the plan has no categories' };
    if (!cats.length) {
      const have = must(await admin('GET', '/admin/categories'), 'categories');
      const old = (have.items || have.categories || [])[0];
      if (!old) return { skipped: 'no category could be made and the store has none' };
      cats.push({ category: old, products: built.flatMap((item) => item.products) });
    }
    // enough stock for every order and sale asked for, so a big run does not run dry
    const sellable = Math.max(
      1,
      plan.counts.products * ((plan.counts.variantsMin + plan.counts.variantsMax) / 2) * 0.7,
    );
    const demand = plan.counts.orders * 3 + plan.counts.sales * 1.5;
    const floorStock = Math.min(
      100000,
      Math.ceil((demand * 1.5) / sellable) * (plan.on.branches ? 3 : 1),
    );
    let vn = 0; // each variant's number in this run
    const lowStock = (number) => number % 10 === 4; // now and then one is nearly out, so "running low" shows up
    const picture = pictures(ctx);
    let made_n = 0;
    outer: for (const { category, products } of cats) {
      for (const product of products) {
        const image = await picture(made_n++);
        const variants = product.opts.map(([size, color], index) => ({
          size,
          color,
          stock: product.soldOut
            ? 0
            : lowStock(vn++)
              ? 3
              : Math.max(product.stock + index * 3, floorStock),
          price: '',
        }));
        const response = await admin('POST', '/admin/products', {
          category_id: category.id,
          name: product.name,
          description: `${profile.label}: made by the Moonloom test-data generator.`,
          price: product.price,
          cost_price: product.cost,
          images: image ? [image] : [],
          is_active: !product.hidden,
          ...(product.rx ? { rx_required: true } : {}),
          variants,
        });
        if (isLimit(response)) {
          ctx.warnings.push('Stopped adding products: the limit was reached.');
          break outer;
        }
        const made = must(response, 'product').product;
        made.variants.forEach((variant, index) =>
          ctx.planned.set(variant.id, variants[index]?.stock ?? 0),
        );
        ctx.products.push(made);
        ctx.count('products');
        if (ctx.flags.warehouses && product.expiry && !ctx.expiryProduct && !product.soldOut) {
          const reply = await admin('PUT', `/admin/products/${made.id}/expiry`, {
            has_expiry: true,
          });
          if (reply.ok) {
            ctx.expiryProduct = made;
            ctx.count('expiry products');
          }
        }
      }
    }
    if (!ctx.made.products)
      return { skipped: 'no product could be made: the limits leave no room' };
    return `${ctx.made.categories || 0} ${profile.label.toLowerCase()} categories, ${ctx.made.products || 0} products`;
  },

  async promotions(ctx) {
    const { tag, plan, admin } = ctx;
    await products(ctx);
    const pool = buyable(ctx);
    const upperTag = tag.toUpperCase();
    const defs = [
      {
        kind: 'order',
        name: `${ctx.profile.promos[0]} 10% (gen ${tag})`,
        type: 'percent',
        value: 10,
        code: `GEN${upperTag}10`,
      },
      {
        kind: 'order',
        name: `${ctx.profile.promos[1]}: Rs. 200 off (gen ${tag})`,
        type: 'amount',
        value: 200,
        code: `GEN${upperTag}200`,
      },
      pool[0] && {
        kind: 'variant',
        name: `${ctx.profile.promos[2]}: item deal (gen ${tag})`,
        type: 'amount',
        value: 100,
        items: [{ product_id: pool[0].id, variant_id: firstStocked(pool[0]).id, qty: 1 }],
      },
      pool[1] &&
        pool[2] && {
          kind: 'bundle',
          name: `${ctx.profile.promos[1]} bundle (gen ${tag})`,
          type: 'percent',
          value: 15,
          items: [
            { product_id: pool[1].id, qty: 1 },
            { product_id: pool[2].id, qty: 1 },
          ],
        },
      {
        kind: 'order',
        name: `${ctx.profile.promos[2]}: big basket 5% (gen ${tag})`,
        type: 'percent',
        value: 5,
        code: `GEN${upperTag}5`,
        min_order: 5000,
      },
    ].filter(Boolean);
    for (let index = 0; index < plan.counts.promotions; index++) {
      const def = defs[index % defs.length];
      const dup =
        index >= defs.length
          ? { name: `${def.name} #${index}`, ...(def.code ? { code: `${def.code}${index}` } : {}) }
          : {};
      const currentAdmin = await admin('POST', '/admin/discounts', {
        ...def,
        ...dup,
        is_active: true,
      });
      if (isLimit(currentAdmin)) {
        ctx.warnings.push('Stopped adding promotions: the limit was reached.');
        break;
      }
      must(currentAdmin, `promotion ${def.name}`);
      if (def.code) (ctx.coupons ||= []).push(dup.code || def.code);
      ctx.count('promotions');
    }
    return `${ctx.made.promotions || 0} promotions${ctx.coupons?.length ? `, coupons ${ctx.coupons.slice(0, 3).join(', ')}` : ''}`;
  },

  // Browsing: visitors open groups of neighbouring products, so each product has other products "viewed together" with it.
  async views(ctx) {
    const { tag, client } = ctx;
    const list = (await products(ctx)).filter(
      (item) => item.slug && item.is_active !== false && !item.rx_required,
    );
    if (list.length < 2) return 'too few products to browse';
    const group = Math.min(5, Math.max(3, Math.ceil(list.length / 6)));
    const clusters = Math.max(1, Math.floor(list.length / group));
    const visitors = Math.min(240, Math.max(40, list.length * 4));
    const safe = String(tag)
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 12);
    const jobs = [];
    for (let index = 0; index < visitors; index++) {
      const id = `gen${safe}visitor${String(index).padStart(5, '0')}x`;
      const start = (index % clusters) * group;
      const seen = list
        .slice(start, start + group)
        .filter((_, position) => (index + position) % 4 !== 3);
      if (index % 5 === 0) seen.push(list[(start + group + index) % list.length]); // someone who wanders off
      for (const item of seen) jobs.push([item.slug, id]);
    }
    let count = 0;
    const queue = jobs.slice();
    const worker = async () => {
      for (let innerIndex; (innerIndex = queue.shift());) {
        const response = await client.call('POST', `/products/${innerIndex[0]}/view`, {
          visitor: innerIndex[1],
        });
        if (response.ok) count++;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    ctx.count('product views', count);
    return `${visitors} visitors, ${count} product views`;
  },

  async shoppers(ctx) {
    const { tag, plan, client } = ctx;
    await products(ctx);
    for (let index = 0; index < plan.counts.shoppers; index++) {
      const name = person(index);
      const email = `shopper${index + 1}.${tag}${GEN_MAIL}`;
      const phone = `0300555${String(1000 + index).slice(-4)}`;
      const result = await client.call('POST', '/auth/register', {
        name,
        email,
        phone,
        password: PW.shopper,
        address: `${10 + index} Canal View`,
        city: 'Lahore',
      });
      const { token } = must(result, `account for ${name}`);
      const as = client.as(token);
      const sh = { who: { name, email, phone }, token, as };
      ctx.shoppers.push(sh);
      ctx.count('shoppers');
      ctx.login('Shopper', email, PW.shopper, ctx.base, name);
      const value = await as('POST', '/account/addresses', {
        label: 'Office',
        name,
        phone,
        address: `Plot ${20 + index}, Main Boulevard`,
        city: 'Lahore',
      });
      if (value.ok) ctx.count('addresses');
      const item = ctx.products.find((product) => product.is_active !== false);
      if (item && index % 2 === 0) {
        const entry = await as('PUT', `/account/wishlist/${item.id}`);
        if (entry.ok) ctx.count('wishlist items');
      }
    }
    return `${plan.counts.shoppers} accounts, each with a saved address`;
  },

  async branches(ctx) {
    const { tag, plan, admin } = ctx;
    await products(ctx);
    for (let index = 0; index < plan.counts.branches; index++) {
      const area = AREAS[index % AREAS.length];
      const currentAdmin = await admin('POST', '/admin/branches', {
        name: `${area}${index >= AREAS.length ? ` ${Math.floor(index / AREAS.length) + 1}` : ''} Branch (gen ${tag})`,
        address: `${30 + index} Main Road, ${area}`,
        city: 'Lahore',
        phone: '042 111 0000',
        lat: LAHORE.lat + index * 0.01,
        lng: LAHORE.lng + index * 0.01,
        delivers: index % 3 !== 2,
        pickup: true,
        radius_km: 15,
        delivery_fee: 100 + index * 20,
      });
      if (isLimit(currentAdmin)) {
        ctx.warnings.push('Stopped adding branches: the limit was reached.');
        break;
      }
      const { branch } = must(currentAdmin, 'branch');
      ctx.branches.push(branch);
      ctx.count('branches');
      const email = `manager${index + 1}.${tag}${GEN_MAIL}`;
      const response = await admin('POST', `/admin/branches/${branch.id}/staff`, {
        name: `${person(index + 4)} (${area})`,
        email,
        password: PW.manager,
      });
      if (response.ok) {
        ctx.login('Branch manager', email, PW.manager, `${ctx.base}/admin`, branch.name);
        ctx.count('managers');
      } else
        ctx.warnings.push(`Manager for ${branch.name}: ${response.json?.error || response.status}`);
    }
    // new products need stock somewhere: in the branches just made, or in the ones the store already has
    let targets = ctx.branches;
    if (!targets.length)
      targets = (must(await admin('GET', '/admin/branches'), 'branches').items || []).slice(0, 3);
    const placed = await stock.fill(
      ctx,
      targets.map((target) => ({ type: 'branch', id: target.id, name: target.name })),
      { tag },
    );
    ctx.count('branch stock lines', placed.lines);
    for (const error of placed.errors) ctx.warnings.push(`Stock: ${error}`);
    if (
      targets[0] &&
      placed.lines &&
      (await stock.levelsAndCount(ctx, { type: 'branch', id: targets[0].id }))
    )
      ctx.count('stock counts');
    if (!ctx.branches.length) ctx.branches = targets; // the store's own branches now carry the new stock, so orders and the till can use them
    await refreshStock(ctx);
    if (!ctx.made.branches)
      return `no new branch (the limit is used up); stocked ${targets.length} existing ones instead`;
    return `${ctx.made.branches || 0} branches, each with a manager login and stock`;
  },

  async warehouses(ctx) {
    const { tag, plan, admin } = ctx;
    await products(ctx);
    for (let index = 0; index < plan.counts.warehouses; index++) {
      const currentAdmin = await admin('POST', '/admin/warehouses', {
        name: `${['Central', 'North', 'South', 'East', 'West'][index] || `Depot ${index + 1}`} Warehouse (gen ${tag})`,
        code: `G${tag}${index}`.slice(0, 8),
        city: 'Lahore',
        address: 'Ring Road',
      });
      if (isLimit(currentAdmin)) {
        ctx.warnings.push('Stopped adding warehouses: the limit was reached.');
        break;
      }
      const { warehouse } = must(currentAdmin, 'warehouse');
      ctx.warehouses.push(warehouse);
      ctx.count('warehouses');
      const email = `warehouse${index + 1}.${tag}${GEN_MAIL}`;
      const response = await admin('POST', `/admin/warehouses/${warehouse.id}/staff`, {
        name: `${person(index + 7)} (warehouse)`,
        email,
        password: PW.warehouse,
      });
      if (response.ok) {
        ctx.login('Warehouse staff', email, PW.warehouse, `${ctx.base}/admin`, warehouse.name);
        ctx.count('warehouse staff');
      }
    }
    if (!ctx.warehouses.length) {
      // the limit is used up: stock and move things between the warehouses the store already has
      const have = (await admin('GET', '/admin/warehouses')).json?.items || [];
      ctx.warehouses.push(...have.filter((item) => item.is_active !== false).slice(0, 2));
      if (ctx.warehouses.length)
        ctx.warnings.push('The warehouse limit was used up, so the existing warehouses were used.');
    }
    const central = ctx.warehouses[0];
    if (!central) return { skipped: 'the store has no warehouse to use' };
    // every warehouse holds the whole planned stock as a reserve; branches get theirs by receipt and by the transfer below
    const reserve = await stock.fill(
      ctx,
      ctx.warehouses.map((warehous) => ({
        type: 'warehouse',
        id: warehous.id,
        name: warehous.name,
      })),
      { tag, reserve: true },
    );
    for (const error of reserve.errors) ctx.warnings.push(`Warehouse stock: ${error}`);
    ctx.count('warehouse stock lines', reserve.lines);
    const lines = ctx.products
      .filter((product) => product.is_active !== false && ctx.expiryProduct?.id !== product.id)
      .slice(0, 6)
      .flatMap((product) =>
        product.variants
          .slice(0, 2)
          .map((variant) => ({ variant_id: variant.id, qty: 40, unit_cost: 300 })),
      );
    if (lines.length && reserve.lines) {
      ctx.count('deliveries');
      const to = ctx.branches[0];
      if (to) {
        const currentAdmin = await admin('POST', '/stock/transfers', {
          from_type: 'warehouse',
          from_id: central.id,
          to_type: 'branch',
          to_id: to.id,
          note: `Generator request ${tag}`,
          items: lines.slice(0, 2).map((line) => ({ variant_id: line.variant_id, qty: 5 })),
        });
        if (currentAdmin.ok) {
          ctx.count('transfers');
          const { id } = currentAdmin.json.transfer;
          for (const item of ['approve', 'dispatch', 'receive']) {
            const response = await admin('POST', `/stock/transfers/${id}/${item}`, {});
            if (!response.ok) {
              ctx.warnings.push(`Transfer ${item}: ${response.json?.error || response.status}`);
              break;
            }
          }
        } else ctx.warnings.push(`Transfer: ${currentAdmin.json?.error || currentAdmin.status}`);
        const adj = await admin('POST', '/stock/adjustments', {
          loc_type: 'warehouse',
          loc_id: central.id,
          variant_id: lines[0].variant_id,
          qty: 2,
          reason: 'damaged',
          bearer: 'store',
        });
        if (adj.ok) {
          ctx.count('write-offs');
          await admin('POST', `/stock/adjustments/${adj.json.adjustment.id}/approve`, {});
        }
      }
    }
    await refreshStock(ctx);
    return `${ctx.made.warehouses || 0} warehouses with staff logins, a delivery, a transfer and a write-off`;
  },

  async loyalty(ctx) {
    const cur = must(await ctx.admin('GET', '/admin/loyalty'), 'loyalty').config;
    if (cur.enabled) {
      ctx.loyaltyOn = true;
      return 'points were already on, so the rules were left as they are';
    }
    must(
      await ctx.admin('PUT', '/admin/loyalty', {
        enabled: true,
        earn_spend: 100,
        redeem_points: 100,
        redeem_value: 50,
        min_redeem: 100,
        max_pct: 20,
        expire_months: 0,
      }),
      'loyalty rules',
    );
    ctx.loyaltyOn = true;
    ctx.count('loyalty rules');
    return 'points on: 1 point per Rs. 100 spent, 100 points = Rs. 50';
  },

  async orders(ctx) {
    const { tag, plan, admin, client } = ctx;
    await products(ctx);
    await refreshStock(ctx);
    await topUp(ctx);
    const pool = buyable(ctx);
    if (!pool.length) return { skipped: 'no product with stock to order' };
    if (!ctx.shoppers.length)
      return {
        skipped: 'no shopper accounts were made in this run; add the Shopper accounts step',
      };
    let { branches } = ctx;
    if (ctx.flags.branches && !branches.length)
      branches = (must(await admin('GET', '/admin/branches'), 'branches').items || []).filter(
        (item) => item.pickup || item.delivers,
      );
    if (ctx.flags.branches && !branches.length)
      return {
        skipped: 'the store has branches switched on but none exist; add the Branches step',
      };
    const SHIP = { address: '14 Canal View', city: 'Lahore' };
    // each order tries one branch, then the next: a branch can be out of one of the items on purpose (stock is split unevenly)
    const fulfilOptions = (number) => {
      if (!ctx.flags.branches) return [undefined];
      const list = branches.map((_, index) => branches[(number + index) % branches.length]);
      return list.map((item) =>
        number % 3 === 2 && item.pickup !== false
          ? { method: 'pickup', branchId: item.id }
          : { method: 'delivery', lat: Number(item.lat), lng: Number(item.lng) },
      );
    };
    const fulfil = (number) => fulfilOptions(number)[0];
    const advance = async (object, to) => {
      for (const status of ['confirmed', 'shipped', 'delivered'].slice(
        0,
        ['confirmed', 'shipped', 'delivered'].indexOf(to) + 1,
      )) {
        if (status === 'shipped' && object.payment_method === 'bank_transfer')
          must(
            await admin('POST', `/admin/orders/${object.id}/payment/paid`, { note: 'Generated' }),
            'mark paid',
          );
        must(
          await admin('PATCH', `/admin/orders/${object.id}/status`, {
            status,
            ...(status === 'shipped'
              ? {
                  tracking: {
                    carrier: 'TCS',
                    number: `TCS${tag}${object.order_number}`.replace(/[^A-Za-z0-9]/g, ''),
                  },
                }
              : {}),
          }),
          `${object.order_number} -> ${status}`,
        );
      }
    };
    // one order shape per slot, cycling: [final state, payment, uses a coupon]
    const SHAPES = [
      ['delivered', 'cod'],
      ['shipped', 'bank_transfer'],
      ['confirmed', 'cod'],
      ['pending', 'cod'],
      ['cancelled', 'cod'],
      ['delivered', 'cod', true],
      ['pending', 'bank_transfer'],
    ];
    let delivered = null;
    const sell = seller(ctx);
    for (let index = 0; index < plan.counts.orders; index++) {
      const [state, pay, coupon] = SHAPES[index % SHAPES.length];
      const sh = ctx.shoppers[index % ctx.shoppers.length];
      const lines = [];
      for (let thirdIndex = 0; thirdIndex < 2; thirdIndex++) {
        const qty = 1 + ((index + thirdIndex) % 2);
        const next = sell.next(
          qty,
          lines.map((line) => line.variantId),
        );
        if (next) lines.push({ variantId: next.id, qty });
      }
      if (!lines.length) {
        ctx.warnings.push(
          `Stopped after ${index} orders: the stock was used up. Ask for fewer orders, or more products.`,
        );
        break;
      }
      let response;
      for (const item of fulfilOptions(index)) {
        response = await client.call(
          'POST',
          '/orders',
          {
            customer: sh.who,
            shipping: SHIP,
            paymentMethod: pay,
            items: lines,
            ...(item ? { fulfilment: item } : {}),
            ...(coupon && ctx.coupons?.[0] ? { couponCode: ctx.coupons[0] } : {}),
          },
          sh.token,
        );
        if (response.ok || !/Choose another branch|does not have/i.test(response.json?.error || ''))
          break;
      }
      if (!response.ok) {
        ctx.warnings.push(`Order ${index + 1}: ${response.json?.error || response.status}`);
        continue;
      }
      const { order } = response.json;
      ctx.count('orders');
      ctx.orders.push(order);
      if (state === 'cancelled')
        must(
          await admin('PATCH', `/admin/orders/${order.id}/status`, { status: 'cancelled' }),
          'cancel',
        );
      else if (state !== 'pending') await advance(order, state);
      if (state === 'delivered' && !delivered) delivered = { o: order, sh };
    }
    // a guest order, tracked by number and phone
    const group = await client.call('POST', '/orders', {
      customer: { name: 'Guest Buyer', email: `guest.${tag}${GEN_MAIL}`, phone: '03005559999' },
      shipping: SHIP,
      paymentMethod: 'cod',
      items: [{ variantId: firstStocked(pool[0]).id, qty: 1 }],
      ...(fulfil(0) ? { fulfilment: fulfil(0) } : {}),
    });
    if (group.ok) {
      ctx.count('orders');
      ctx.count('guest orders');
    }
    // a return on a delivered order: approved
    if (delivered) {
      const full = must(await admin('GET', `/admin/orders/${delivered.o.id}`), 'order').order;
      const ask = await delivered.sh.as('POST', `/account/orders/${delivered.o.id}/return`, {
        items: [{ id: full.items[0].id, qty: 1 }],
        reason: 'Does not fit',
        note: 'Generated return request',
      });
      if (ask.ok) {
        ctx.count('return requests');
        const mine = await delivered.sh.as('GET', '/orders/mine');
        const ret = mine.json?.items?.find((item) => item.id === delivered.o.id)?.returns?.at(-1);
        if (ret)
          await admin('PATCH', `/admin/orders/returns/${ret.id}`, {
            action: 'approve',
            note: 'Send it back with the tags on.',
          });
      } else ctx.warnings.push(`Return request: ${ask.json?.error || ask.status}`);
    }
    if (ctx.loyaltyOn) {
      const currentAdmin = await admin('GET', '/admin/loyalty/members');
      const who = currentAdmin.json?.items?.[0];
      if (who) {
        const response = await admin('POST', `/admin/loyalty/members/${who.id}/adjust`, {
          points: 50,
          note: `Generator bonus ${tag}`,
        });
        if (response.ok) ctx.count('point corrections');
      }
    }
    return `${ctx.made.orders || 0} orders: delivered, shipped, confirmed, pending, cancelled, with a coupon, a guest order and a return`;
  },

  async till(ctx) {
    const { tag, plan, admin } = ctx;
    await products(ctx);
    await refreshStock(ctx);
    await topUp(ctx);
    const pool = buyable(ctx);
    let { branches } = ctx;
    if (!branches.length)
      branches = must(await admin('GET', '/admin/branches'), 'branches').items || [];
    if (!branches.length) return { skipped: 'the till works from a branch; add the Branches step' };
    if (!pool.length) return { skipped: 'no product with stock to sell' };
    const sell = (as, items, extra = {}) =>
      as('POST', '/pos/sales', {
        clientId: uid(),
        items,
        payments: [{ method: 'cash', amount: 1000000 }],
        ...extra,
      });
    // who sells: new cashiers up to the store's cap, then (if the cap is used up) cashiers the store already has
    const crew = [];
    for (let index = 0; index < plan.counts.cashiers; index++) {
      const branch = branches[index % branches.length];
      const email = `cashier${index + 1}.${tag}${GEN_MAIL}`;
      const currentAdmin = await admin('POST', '/admin/pos/cashiers', {
        name: `${person(index + 2)} (till)`,
        email,
        password: PW.cashier,
        branchId: branch.id,
        maxDiscountPct: [10, 5, 15, 0][index % 4],
        canRefund: index % 2 === 0,
      });
      if (isLimit(currentAdmin)) {
        ctx.warnings.push('Stopped adding cashiers: the limit was reached.');
        break;
      }
      must(currentAdmin, 'cashier');
      ctx.count('cashiers');
      crew.push({ email, b: branch, refund: index % 2 === 0, note: '' });
    }
    if (!crew.length) {
      const have = (await admin('GET', '/admin/pos')).json?.cashiers || [];
      // ones this generator made before first: their password is known
      const ordered = [
        ...have.filter((item) => String(item.email).endsWith(GEN_MAIL)),
        ...have.filter((item) => !String(item.email).endsWith(GEN_MAIL)),
      ].slice(0, Math.max(1, plan.counts.cashiers || 3));
      for (const item of ordered) {
        const value = branches.find((branch) => branch.id === item.branch_id) || branches[0];
        let note = 'existing cashier';
        if (!(await ctx.client.login(item.email, PW.cashier))) {
          const currentAdmin = await admin('POST', `/admin/pos/cashiers/${item.id}/password`, {
            password: PW.cashier,
          });
          if (!currentAdmin.ok) continue;
          note = 'existing cashier, password reset';
        }
        crew.push({ email: item.email, b: value, refund: !!item.can_refund, note });
      }
      if (!crew.length)
        return { skipped: 'the store has no cashier the generator could sign in as' };
      ctx.warnings.push(
        "The cashier limit was already used up, so the till uses the store's existing cashiers (their password is now the one shown).",
      );
    }
    let first = true;
    for (const [key, { email, b: value, refund, note }] of crew.entries()) {
      ctx.login(
        'Cashier',
        email,
        PW.cashier,
        `${ctx.base}/pos`,
        `${value.name}, can${refund ? '' : 'not'} refund${note ? `, ${note}` : ''}`,
      );
      const as = ctx.client.as(await ctx.client.login(email, PW.cashier));
      const open = await as('POST', '/pos/shift/open', { openingCash: 5000 });
      if (open.ok) ctx.count('shifts');
      else if (!/already|open/i.test(open.json?.error || ''))
        ctx.warnings.push(`${email} shift: ${open.json?.error || open.status}`);
      const number =
        Math.floor(plan.counts.sales / crew.length) +
        (key < plan.counts.sales % crew.length ? 1 : 0); // the total is exact
      let last = null;
      for (let thirdIndex = 0; thirdIndex < number; thirdIndex++) {
        const next = seller(ctx).next(1);
        if (!next) {
          ctx.warnings.push(
            `Till at ${value.name}: the stock was used up after ${thirdIndex} sales.`,
          );
          break;
        }
        const extra =
          thirdIndex % 3 === 1
            ? {
                payments: [
                  { method: 'card', amount: 10 },
                  { method: 'cash', amount: 1000000 },
                ],
              }
            : thirdIndex % 3 === 2 && key % 4 !== 3
              ? { discount: { type: 'percent', value: 2 } }
              : {};
        let currentSell = await sell(as, [{ variantId: next.id, qty: 1 }], extra);
        // this cashier cannot give that discount: sell at full price. This branch has none of that item: try another item.
        if (
          !currentSell.ok &&
          extra.discount &&
          /PIN|discount/i.test(currentSell.json?.error || '')
        )
          currentSell = await sell(as, [{ variantId: next.id, qty: 1 }]);
        for (
          let counter = 0;
          !currentSell.ok && /out of stock/i.test(currentSell.json?.error || '') && counter < 8;
          counter++
        ) {
          const other = seller(ctx).next(1);
          if (!other) break;
          currentSell = await sell(as, [{ variantId: other.id, qty: 1 }]);
        }
        if (currentSell.ok) {
          ctx.count('till sales');
          last = currentSell.json.receipt;
        } else
          ctx.warnings.push(
            `Sale at ${value.name}: ${currentSell.json?.error || currentSell.status}`,
          );
      }
      if (last && key % 2 === 0) {
        const rf = await as('POST', `/pos/sales/${last.id}/refund`, {
          items: [{ orderItemId: last.items[0].id, qty: 1 }],
          method: 'cash',
          reason: 'Generated refund',
          restock: true,
        });
        if (rf.ok) ctx.count('till refunds');
      }
      if (first) {
        await as('POST', '/pos/holds', {
          label: 'Held by the generator',
          items: [{ variantId: firstStocked(pool[0]).id, qty: 1 }],
        });
        ctx.count('held carts');
        first = false;
      }
      if (key % 2 === 1) {
        const sh = (await as('GET', '/pos/shift')).json?.shift;
        if (sh) {
          const cl = await as('POST', '/pos/shift/close', {
            countedCash: sh.expected_cash - 50,
            note: 'Generated: drawer a little short',
          });
          if (cl.ok) ctx.count('closed shifts');
        }
      }
    }
    return `${ctx.made.cashiers || 0} cashier logins, ${ctx.made['till sales'] || 0} sales, shifts, refunds and a held cart`;
  },

  async rx(ctx) {
    const { tag, plan, admin, client } = ctx;
    await products(ctx);
    await refreshStock(ctx);
    const med = ctx.products.find(
      (product) => product.rx_required && product.variants?.some((variant) => variant.stock > 0),
    );
    const emails = [];
    for (let index = 0; index < Math.max(1, plan.counts.pharmacists); index++) {
      const email = `pharmacist${index + 1}.${tag}${GEN_MAIL}`;
      const currentAdmin = await admin('POST', '/admin/rx/pharmacists', {
        name: `Dr. ${person(index + 5)}`,
        email,
        phone: '03005550180',
        password: PW.pharmacist,
        licenseNo: `PMDC-${tag}${index}`,
      });
      if (isLimit(currentAdmin)) break;
      must(currentAdmin, 'pharmacist');
      ctx.count('pharmacists');
      ctx.login(
        'Pharmacist',
        email,
        PW.pharmacist,
        `${ctx.base}/pharmacist`,
        'reviews prescriptions',
      );
      emails.push(email);
    }
    if (!med)
      return `${ctx.made.pharmacists || 0} pharmacist logins (no prescription-only product with stock, so no uploads)`;
    const pharm = ctx.client.as(await client.login(emails[0], PW.pharmacist));
    const flows = [
      ['approve', { decision: 'approve', validDays: 90 }],
      [
        'reject',
        {
          decision: 'reject',
          reason: 'The doctor registration number cannot be read. Please upload a clearer photo.',
        },
      ],
      ['wait', null],
    ];
    for (const [key, [name, decision]] of flows.entries()) {
      const who = {
        name: person(key + 6),
        email: `rx${key + 1}.${tag}${GEN_MAIL}`,
        phone: `030055508${key}0`,
      };
      const up = must(
        await client.upload(
          '/rx/uploads',
          {
            patientName: who.name,
            patientPhone: who.phone,
            doctorName: 'Ahmed Raza',
            doctorReg: 'PMDC-4411',
          },
          samplePrescription(),
        ),
        'prescription upload',
      );
      ctx.count('prescriptions');
      const response = await client.call('POST', '/orders', {
        customer: who,
        shipping: { address: '14 Canal View', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId: firstStocked(med).id, qty: 1 }],
        prescriptions: [{ id: up.id, token: up.token }],
        ...(ctx.flags.branches && ctx.branches[0]
          ? {
              fulfilment: {
                method: 'delivery',
                lat: Number(ctx.branches[0].lat),
                lng: Number(ctx.branches[0].lng),
              },
            }
          : {}),
      });
      if (response.ok) ctx.count('prescription orders');
      else ctx.warnings.push(`Prescription order: ${response.json?.error || response.status}`);
      if (decision)
        must(
          await pharm('POST', `/pharmacist/prescriptions/${up.id}/review`, decision),
          `review (${name})`,
        );
    }
    return `${ctx.made.pharmacists || 0} pharmacist logins; prescriptions approved, refused and waiting`;
  },
};
