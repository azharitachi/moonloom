import { execFileSync } from 'node:child_process';
import {
  RUN,
  adminLogin,
  api,
  eq,
  go,
  money,
  ok,
  section,
  shopperToken,
  step,
  toastSeen,
} from '../harness.mjs';

section('pos', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
  const sql = (query) =>
    execFileSync(
      'npx',
      [
        'wrangler',
        'd1',
        'execute',
        'moonloom',
        '--local',
        '--persist-to',
        STATE,
        '--command',
        query,
      ],
      { stdio: 'ignore' },
    );
  const now = () => new Date().toISOString();
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `Pos cat ${RUN}` })).json.category;
  const make = async (number, price, extra = {}) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Till ${RUN} ${number}`,
        price,
        cost_price: Math.round(price / 2),
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock: 0, price: '', ...extra }],
      })
    ).json.product;
  const bearer = (text) => ({ authorization: `Bearer ${text}` });
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: bearer(text) });
  const uid = () => `sale-${RUN}-${Math.random().toString(36).slice(2, 10)}`;
  const BR = (number) => ({
    name: `Till ${number} ${RUN}`,
    address: `${number} Main Road`,
    city: 'Lahore',
    phone: '042 111 0000',
    lat: 31.52,
    lng: 74.35,
    delivers: true,
    pickup: true,
    radius_km: 10,
    delivery_fee: 100,
  });
  const cashierBody = (number, branchId, extra = {}) => ({
    name: `Cashier ${number}`,
    email: `cashier.${number}.${RUN}@example.com`,
    password: 'Passw0rd!x',
    branchId,
    maxDiscountPct: 10,
    canRefund: true,
    ...extra,
  });
  const login = async (email) =>
    (await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false }))
      .json;
  const dbq = async (query) => (await api.call('GET', query)).json;
  let place;
  let Block;
  let p1;
  let p2;
  let p3;
  let cA;
  let cB;
  let ta;
  let tb;
  let ca;
  let cb;
  const pin = '4821';
  const bstock = async (branchId, variantId) =>
    (
      await api.call(
        'GET',
        `/admin/branches/${branchId}/stock?q=${encodeURIComponent(`Till ${RUN}`)}&limit=100`,
      )
    ).json.items.find((item) => item.variant_id === variantId)?.stock;
  const total = async (slug) =>
    (await api.call('GET', `/products/${slug}`, null, { auth: false })).json.product.variants[0]
      .stock;
  const cart = (...pairs) =>
    pairs.map(([value, query]) => ({ variantId: value.variants[0].id, qty: query }));
  const sale = (text, items, extra = {}) =>
    as(text)('POST', '/pos/sales', {
      clientId: uid(),
      items,
      payments: [{ method: 'cash', amount: 100000 }],
      ...extra,
    });

  await step(
    page,
    'the till is off by default: no POS, no cashiers, and branches alone do not turn it on',
    async () => {
      eq((await api.call('GET', '/settings?parts=all')).json.pos, false, 'off');
      let response = await api.call('GET', '/admin/pos');
      eq(response.status, 200, 'page loads');
      eq(response.json.enabled, false, 'disabled');
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      response = await api.call('GET', '/admin/pos');
      eq(response.json.enabled, false, 'branches alone are not enough');
      eq(response.json.branches, true, 'says branches are on');
      place = (await api.call('POST', '/admin/branches', BR('A'))).json.branch;
      Block = (await api.call('POST', '/admin/branches', BR('B'))).json.branch;
      eq(
        (await api.call('POST', '/admin/pos/cashiers', cashierBody('x', place.id))).status,
        404,
        'cannot add a cashier while off',
      );
      eq(
        (await api.call('PUT', '/admin/pos/settings', { paper: 'a4' })).status,
        404,
        'no settings while off',
      );
    },
  );

  await step(page, 'the owner switches the till on (2 cashiers); the shop learns it', async () => {
    sql(
      `DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 2, '${now()}');`,
    );
    eq((await api.call('GET', '/settings?parts=all')).json.pos, true, 'on');
    const pub = (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
    ok(
      pub.pos === false && pub.warehouses === false && !pub.fbr && pub.authority === null,
      'shoppers are not told about the till, warehouses, FBR or authority',
    );
    const result = (await api.call('GET', '/admin/pos')).json;
    eq(result.enabled, true, 'enabled');
    eq(result.limit, 2, 'limit');
    eq(result.used, 0, 'none yet');
    eq(result.settings.paper, '80mm', 'default paper');
  });

  await step(
    page,
    'cashiers: validation, plan limit, one branch each, edit, password',
    async () => {
      const bad = async (extra, code, why) =>
        eq(
          (await api.call('POST', '/admin/pos/cashiers', cashierBody('v', place.id, extra))).status,
          code,
          why,
        );
      await bad({ name: '' }, 400, 'name');
      await bad({ email: 'nope' }, 400, 'email');
      await bad({ password: 'short' }, 400, 'password');
      await bad({ branchId: 'missing' }, 404, 'branch must exist');
      await bad({ maxDiscountPct: 101 }, 400, 'limit over 100');
      await bad({ maxDiscountPct: -1 }, 400, 'negative limit');
      let response = await api.call(
        'POST',
        '/admin/pos/cashiers',
        cashierBody('a', place.id, { maxDiscountPct: 10, canRefund: true }),
      );
      eq(response.status, 201, JSON.stringify(response.json));
      cA = response.json.cashier;
      eq(
        (await api.call('POST', '/admin/pos/cashiers', cashierBody('a', place.id))).status,
        409,
        'email already used',
      );
      response = await api.call(
        'POST',
        '/admin/pos/cashiers',
        cashierBody('b', Block.id, { maxDiscountPct: 0, canRefund: false }),
      );
      eq(response.status, 201, JSON.stringify(response.json));
      cB = response.json.cashier;
      response = await api.call('POST', '/admin/pos/cashiers', cashierBody('c', place.id));
      eq(response.status, 403, 'plan limit');
      eq(response.json.details?.code, 'limit_reached', 'code');
      const line = (await api.call('GET', '/admin/pos')).json;
      eq(line.used, 2, 'used');
      eq(line.cashiers.find((cashier) => cashier.id === cA.id).branch_id, place.id, 'branch');
      response = await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { maxDiscountPct: 5 });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.cashier.max_discount_pct, 5, 'limit changed');
      eq(response.json.cashier.can_refund, false, 'refund flag kept');
      eq(
        (await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { maxDiscountPct: 500 })).status,
        400,
        'bad limit on edit',
      );
      eq(
        (await api.call('PUT', `/admin/pos/cashiers/nope`, { maxDiscountPct: 5 })).status,
        404,
        'unknown cashier',
      );
      eq(
        (await api.call('POST', `/admin/pos/cashiers/${cB.id}/password`, { password: 'x' })).status,
        400,
        'weak new password',
      );
      eq(
        (
          await api.call('POST', `/admin/pos/cashiers/${cB.id}/password`, {
            password: 'Passw0rd!x',
          })
        ).status,
        200,
        'password reset',
      );
      await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { maxDiscountPct: 0 });
      ca = await login(cA.email);
      eq(ca.user.role, 'cashier', 'role');
      ta = ca.token;
      cb = await login(cB.email);
      tb = cb.token;
      response = await api.call('POST', '/admin/pos/cashiers', cashierBody('d', place.id));
      eq(response.status, 403, 'still full');
    },
  );

  await step(
    page,
    'a cashier is locked in: no admin, no branch app, other roles cannot use the till',
    async () => {
      for (const item of [
        '/admin/orders',
        '/admin/products',
        '/admin/pos',
        '/admin/branches',
        '/admin/customers',
      ])
        eq((await as(ta)('GET', item)).status, 403, `admin ${item}`);
      eq((await as(ta)('POST', '/admin/products', {})).status, 403, 'cannot create products');
      eq((await as(ta)('GET', '/branch/orders')).status, 403, 'not the branch app');
      eq((await as(ta)('GET', '/branch/stock')).status, 403, 'not branch stock');
      eq((await api.call('GET', '/pos/me', null, { auth: false })).status, 401, 'signed out');
      const shopper = await shopperToken(`pos.shopper.${RUN}@example.com`);
      eq((await as(shopper)('GET', '/pos/me')).status, 403, 'a customer cannot use the till');
      eq((await api.call('GET', '/pos/me')).status, 403, 'not even the owner');
      const me = (await as(ta)('GET', '/pos/me')).json;
      eq(me.branch.id, place.id, 'its own branch');
      eq(me.shift, null, 'no shift yet');
      eq(me.cashier.maxDiscountPct, 10, 'discount limit');
      eq(me.settings.paper, '80mm', 'paper');
    },
  );

  await step(
    page,
    'barcodes: set on a variant, unique in the whole shop, checked for format, can be cleared',
    async () => {
      p1 = await make('Tee', 2000, { barcode: `${RUN}-111` });
      p2 = await make('Cap', 500);
      p3 = await make('Bag', 1000);
      eq(
        (await dbq(`/admin/products/${p1.id}`)).product.variants[0].barcode,
        `${RUN}-111`,
        'saved',
      );
      const put = (product, barcode) =>
        api.call('PUT', `/admin/products/${product.id}`, {
          category_id: cat.id,
          name: product.name,
          price: product.price,
          is_active: true,
          variants: [
            {
              id: product.variants[0].id,
              size: 'Standard',
              color: 'Standard',
              stock: 0,
              price: '',
              barcode,
            },
          ],
        });
      let currentPut = await put(p2, `${RUN}-111`);
      eq(currentPut.status, 409, 'another item has it');
      ok(/barcode/i.test(currentPut.json.error), currentPut.json.error);
      currentPut = await put(p2, `${RUN}-111`.toLowerCase());
      eq(currentPut.status, 409, 'case does not make a new code');
      for (const item of ['ab', 'has space', '-start', '☃☃☃☃', 'x'.repeat(49)])
        eq((await put(p2, item)).status, 400, `format ${item.slice(0, 8)}`);
      eq((await put(p2, `${RUN}-222`)).status, 200, 'a free code');
      eq((await put(p3, `${RUN}-333`)).status, 200, 'third');
      currentPut = await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Till ${RUN} Dup`,
        price: 100,
        is_active: true,
        variants: [{ size: 'S', color: 'Standard', stock: 0, barcode: `${RUN}-111` }],
      });
      eq(currentPut.status, 409, 'a new product cannot reuse a code');
      currentPut = await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Till ${RUN} Twice`,
        price: 100,
        is_active: true,
        variants: [
          { size: 'S', color: 'Standard', stock: 0, barcode: `${RUN}-444` },
          { size: 'M', color: 'Standard', stock: 0, barcode: `${RUN}-444` },
        ],
      });
      ok([400, 409].includes(currentPut.status), 'the same code on two variants of one product');
      eq(
        (await api.call('GET', `/admin/products?q=${RUN}-222`)).json.items.some(
          (item) => item.id === p2.id,
        ),
        true,
        'admin search finds it by barcode',
      );
      currentPut = await put(p3, '');
      eq(currentPut.status, 200, 'cleared');
      eq((await dbq(`/admin/products/${p3.id}`)).product.variants[0].barcode ?? null, null, 'gone');
      eq((await put(p2, `${RUN}-333`)).status, 200, 'a cleared code is free again');
      currentPut = await api.call('PUT', `/admin/products/${p2.id}`, {
        category_id: cat.id,
        name: p2.name,
        price: p2.price,
        is_active: true,
        variants: [
          { id: p2.variants[0].id, size: 'Standard', color: 'Standard', stock: 0, price: '' },
        ],
      });
      eq(
        (await dbq(`/admin/products/${p2.id}`)).product.variants[0].barcode,
        `${RUN}-333`,
        'leaving the field out keeps the code',
      );
      await put(p3, `${RUN}-333`).then((item) => eq(item.status, 409, "p3 cannot take p2's code"));
      await put(p3, `${RUN}-555`);
      await put(p2, `${RUN}-222`);
      eq(
        JSON.stringify(
          (await api.call('GET', `/products/${p1.slug}`, null, { auth: false })).json,
        ).includes(`${RUN}-111`),
        false,
        'shoppers never see barcodes',
      );
    },
  );

  await step(
    page,
    'barcodes in Excel: add, change, duplicates inside the file and against the shop are refused',
    async () => {
      const nm = `Till ${RUN} Xl`;
      let response = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [{ name: nm, category: cat.name, price: 800, stock: 0, barcode: `${RUN}-XL1` }],
        },
      });
      eq(response.status, 200, JSON.stringify(response.json));
      const px = (await api.call('GET', `/admin/products?q=${encodeURIComponent(nm)}`)).json
        .items[0];
      eq(
        (await dbq(`/admin/products/${px.id}`)).product.variants[0].barcode,
        `${RUN}-XL1`,
        'imported',
      );
      response = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [
            { name: `${nm} dup`, category: cat.name, price: 800, stock: 0, barcode: `${RUN}-111` },
          ],
        },
      });
      ok(
        response.status >= 400 || (response.json.errors || []).length,
        'a code owned by another item',
      );
      response = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [
            { name: `${nm} a`, category: cat.name, price: 800, stock: 0, barcode: `${RUN}-XL2` },
            { name: `${nm} b`, category: cat.name, price: 800, stock: 0, barcode: `${RUN}-xl2` },
          ],
        },
      });
      ok(
        response.status >= 400 || (response.json.errors || []).length,
        'the same code twice in one file',
      );
      eq(
        (await api.call('GET', `/admin/products?q=${encodeURIComponent(`${nm} a`)}`)).json.items
          .length,
        0,
        'nothing was half-imported',
      );
    },
  );

  await step(
    page,
    'branch stock for the till; scanning finds items, an unknown code is "not found"',
    async () => {
      await api.call('PUT', `/admin/branches/${place.id}/stock`, {
        items: [
          { variantId: p1.variants[0].id, stock: 10 },
          { variantId: p2.variants[0].id, stock: 5 },
          { variantId: p3.variants[0].id, stock: 0 },
        ],
      });
      await api.call('PUT', `/admin/branches/${Block.id}/stock`, {
        items: [
          { variantId: p1.variants[0].id, stock: 1 },
          { variantId: p2.variants[0].id, stock: 0 },
        ],
      });
      let response = await as(ta)('GET', `/pos/barcode/${RUN}-111`);
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.item.variant_id, p1.variants[0].id, 'item');
      eq(response.json.item.price, 2000, 'price');
      eq(response.json.item.stock, 10, 'stock at THIS branch');
      eq(
        (await as(tb)('GET', `/pos/barcode/${RUN}-111`)).json.item.stock,
        1,
        'the other branch sees its own stock',
      );
      eq(
        (await as(ta)('GET', `/pos/barcode/${RUN}-111`.toLowerCase())).status,
        200,
        'scanner case does not matter',
      );
      eq((await as(ta)('GET', '/pos/barcode/NOPE-0000')).status, 404, 'unknown code');
      eq(
        (await as(ta)('GET', '/pos/barcode/%20')).status === 404 ||
          (await as(ta)('GET', '/pos/barcode/%20')).status === 400,
        true,
        'blank code',
      );
      response = await as(ta)('GET', `/pos/items?q=${encodeURIComponent(`Till ${RUN} Cap`)}`);
      eq(response.json.items.length, 1, 'search by name');
      eq(
        (await as(ta)('GET', `/pos/items?q=${RUN}-222`)).json.items.length,
        1,
        'search by barcode',
      );
      response = await as(ta)('GET', `/pos/items?q=${encodeURIComponent(`Till ${RUN}`)}`);
      eq(
        response.json.items.length,
        2,
        'the till lists only what this branch holds (the item with 0 here is hidden)',
      );
      ok(
        !response.json.items.some((item) => item.product_id === p3.id),
        'an item this branch has none of is not listed',
      );
      const scan = await as(tb)('GET', `/pos/barcode/${RUN}-222`);
      eq(scan.status, 200, 'scanning still finds an item this branch has none of');
      eq(scan.json.item.stock, 0, 'and says there are none here');
      ok(
        response.json.items.every((item) => !('cost_price' in item)),
        'no costs at the till',
      );
      eq((await as(ta)('GET', '/pos/items?q=%25')).status, 200, 'wildcards are harmless');
      // paging: a big catalogue is listed 24 products at a time, nothing is repeated or lost, and the category filter runs on the server
      const pgCat = `Pg${RUN}`;
      response = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Categories: [{ name: pgCat }],
          Products: Array.from({ length: 30 }, (_, index) => ({
            name: `Page ${RUN} ${String(index + 1).padStart(2, '0')}`,
            category: pgCat,
            price: 300,
            [`stock:${place.name}`]: 5, // the till lists only what the branch holds
          })),
        },
      });
      eq(response.status, 200, JSON.stringify(response.json).slice(0, 300));
      ok(
        !(response.json.errors || []).length &&
          (response.json.created ?? response.json.added ?? 30) >= 30,
        `import result ${JSON.stringify(response.json).slice(0, 400)}`,
      );
      const pq = `/pos/items?q=${encodeURIComponent(`Page ${RUN}`)}`;
      const p0 = (await as(ta)('GET', pq)).json;
      const p1b = (await as(ta)('GET', `${pq}&page=1`)).json;
      const p2b = (await as(ta)('GET', `${pq}&page=2`)).json;
      eq(p0.items.length, 24, 'first page');
      eq(p0.has_more, true, 'more to come');
      eq(p1b.items.length, 6, 'second page holds the rest');
      eq(p1b.has_more, false, 'last page');
      eq(p2b.items.length, 0, 'past the end is empty');
      eq(
        new Set([...p0.items, ...p1b.items].map((item) => item.variant_id)).size,
        30,
        'no repeats, none missing',
      );
      eq(p0.items[0].name, `Page ${RUN} 01`, 'alphabetical');
      eq(p1b.items[5].name, `Page ${RUN} 30`, 'ends at 30');
      ok(p0.categories.includes(pgCat), 'categories come with the list');
      response = await as(ta)('GET', `/pos/items?category=${encodeURIComponent(pgCat)}&limit=10`);
      eq(response.json.items.length, 10, 'category + page size');
      ok(
        response.json.items.every((item) => item.category === pgCat),
        'only that category',
      );
      eq(response.json.has_more, true, 'category has more');
      eq(
        (await as(ta)('GET', '/pos/items?page=-4&limit=1000')).status,
        200,
        'odd paging values are harmless',
      );
      sql(`UPDATE products SET is_active = 0 WHERE id = '${p3.id}'`);
      eq(
        (await as(ta)('GET', `/pos/barcode/${RUN}-555`)).status,
        404,
        'a hidden product is not sold',
      );
      sql(`UPDATE products SET is_active = 1 WHERE id = '${p3.id}'`);
    },
  );

  await step(
    page,
    'shifts: nothing is sold without one; opening cash is checked; one open shift per cashier',
    async () => {
      let currentSale = await sale(ta, cart([p1, 1]));
      eq(currentSale.status, 409, 'no shift');
      eq(currentSale.json.details?.code, 'no_shift', 'code');
      eq(
        (await as(ta)('POST', '/pos/quote', { items: cart([p1, 1]) })).status,
        409,
        'no quote either',
      );
      eq(
        (await as(ta)('POST', '/pos/shift/close', { countedCash: 0 })).status,
        409,
        'nothing to close',
      );
      for (const item of [-1, 1.5, 'abc', 99999999999])
        eq(
          (await as(ta)('POST', '/pos/shift/open', { openingCash: item })).status,
          400,
          `opening ${item}`,
        );
      currentSale = await as(ta)('POST', '/pos/shift/open', { openingCash: 5000 });
      eq(currentSale.status, 201, JSON.stringify(currentSale.json));
      eq(currentSale.json.shift.opening_cash, 5000, 'opening');
      eq(currentSale.json.shift.expected_cash, 5000, 'expected = opening');
      eq((await as(ta)('POST', '/pos/shift/open', { openingCash: 0 })).status, 409, 'already open');
      currentSale = await as(tb)('POST', '/pos/shift/open', {});
      eq(currentSale.status, 201, 'opening cash defaults to 0');
      eq(currentSale.json.shift.opening_cash, 0, 'zero');
      eq(
        (await as(ta)('GET', '/pos/me')).json.shift.id !==
          (await as(tb)('GET', '/pos/me')).json.shift.id,
        true,
        'separate shifts',
      );
    },
  );

  await step(
    page,
    'a cash sale: stock leaves THIS branch, the order is paid and delivered, the receipt adds up',
    async () => {
      const before = {
        a: await bstock(place.id, p1.variants[0].id),
        t: await total(p1.slug),
        b: await bstock(Block.id, p1.variants[0].id),
      };
      const response = await as(ta)('POST', '/pos/quote', { items: cart([p1, 2], [p2, 1]) });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.total, 4500, 'quote total');
      eq(response.json.subtotal, 4500, 'subtotal');
      const id = uid();
      const reply = await as(ta)('POST', '/pos/sales', {
        clientId: id,
        items: cart([p1, 2], [p2, 1]),
        payments: [{ method: 'cash', amount: 5000 }],
        customer: { name: 'Hina', phone: '0300 1234567' },
      });
      eq(reply.status, 201, JSON.stringify(reply.json));
      const rc = reply.json.receipt;
      eq(rc.total, 4500, 'total');
      eq(rc.change_due, 500, 'change');
      eq(rc.tendered, 5000, 'tendered');
      eq(rc.payments[0].amount, 4500, 'cash applied is net of change');
      eq(rc.items.length, 2, 'lines');
      eq(rc.cashier, cA.name, 'cashier on the slip');
      eq(rc.branch.id, place.id, 'branch on the slip');
      eq(rc.customer.name, 'Hina', 'customer');
      ok(/^[A-Z0-9-]+$/i.test(rc.order_number), 'number');
      eq(await bstock(place.id, p1.variants[0].id), before.a - 2, 'branch stock');
      eq(await bstock(Block.id, p1.variants[0].id), before.b, 'other branch untouched');
      eq(await total(p1.slug), before.t - 2, 'shop total follows');
      const dup = await as(ta)('POST', '/pos/sales', {
        clientId: id,
        items: cart([p1, 2], [p2, 1]),
        payments: [{ method: 'cash', amount: 5000 }],
      });
      eq(dup.status, 200, 'the same sale sent twice');
      eq(dup.json.duplicate, true, 'flagged');
      eq(dup.json.receipt.order_number, rc.order_number, 'same receipt');
      eq(await bstock(place.id, p1.variants[0].id), before.a - 2, 'not taken twice');
      eq(
        (
          await as(tb)('POST', '/pos/sales', {
            clientId: id,
            items: cart([p1, 1]),
            payments: [{ method: 'cash', amount: 3000 }],
          })
        ).status,
        409,
        'another till cannot reuse the id',
      );
      const item = (await api.call('GET', `/admin/orders?q=${rc.order_number}`)).json.items[0];
      ok(item, 'the owner sees it');
      eq(item.status, 'delivered', 'delivered at once');
      eq(item.payment_method, 'cash', 'method');
      eq(item.fulfilment.method, 'walkin', 'counter sale');
      eq(item.fulfilment.branch_id, place.id, 'branch');
      const live = (await as(ta)('GET', '/pos/me')).json.shift;
      eq(live.sales_count, 1, 'shift counts it');
      eq(live.expected_cash, 5000 + 4500, 'expected cash = opening + cash taken (not the change)');
      eq(live.by_method.cash, 4500, 'by method');
    },
  );

  await step(
    page,
    'validation of a sale: empty, bad qty, unknown/hidden item, short stock, short payment, overpay, line limits',
    async () => {
      const callback = (items, extra) => sale(ta, items, extra);
      eq((await callback([])).status, 400, 'empty cart');
      eq((await callback(undefined)).status, 400, 'no cart');
      for (const item of [0, -1, 1.5, 'x', 1001])
        eq(
          (await callback([{ variantId: p1.variants[0].id, qty: item }])).status,
          400,
          `qty ${item}`,
        );
      eq((await callback([{ variantId: 'nope', qty: 1 }])).status, 400, 'unknown item');
      eq((await callback([{ qty: 1 }])).status, 400, 'no item id');
      eq(
        (
          await callback(
            Array.from({ length: 101 }, () => ({ variantId: p1.variants[0].id, qty: 1 })),
          )
        ).status,
        400,
        'too many lines',
      );
      let response = await callback(cart([p1, 11]));
      eq(response.status, 400, 'more than this branch has');
      eq(response.json.details?.code, 'short_stock', 'code');
      eq(response.json.details?.have, 8, 'how many it has');
      response = await callback(cart([p3, 1]));
      eq(response.status, 400, 'zero stock here');
      eq(response.json.details?.code, 'short_stock', 'out of stock');
      response = await callback(cart([p1, 1]), { payments: [{ method: 'cash', amount: 1999 }] });
      eq(response.status, 400, 'short');
      eq(response.json.details?.code, 'short_payment', 'code');
      eq(response.json.details?.short, 1, 'by how much');
      eq((await callback(cart([p1, 1]), { payments: [] })).status, 400, 'no payment');
      eq((await callback(cart([p1, 1]), { payments: undefined })).status, 400, 'payments missing');
      eq(
        (await callback(cart([p1, 1]), { payments: [{ method: 'cheque', amount: 2000 }] })).status,
        400,
        'method',
      );
      eq(
        (await callback(cart([p1, 1]), { payments: [{ method: 'cash', amount: -5 }] })).status,
        400,
        'negative',
      );
      eq(
        (await callback(cart([p1, 1]), { payments: [{ method: 'card', amount: 2500 }] })).status,
        400,
        'card cannot be more than the bill',
      );
      eq(
        (
          await callback(cart([p1, 1]), {
            payments: Array.from({ length: 7 }, () => ({ method: 'cash', amount: 1000 })),
          })
        ).status,
        400,
        'too many payment lines',
      );
      eq(
        (
          await as(ta)('POST', '/pos/sales', {
            items: cart([p1, 1]),
            payments: [{ method: 'cash', amount: 2000 }],
          })
        ).status,
        400,
        'sale id is required',
      );
      eq((await callback(cart([p1, 1]), { clientId: 'short' })).status, 400, 'sale id too short');
      eq(
        (await callback(cart([p1, 1]), { customer: { name: 'A', phone: 'abc' } })).status,
        400,
        'bad phone',
      );
      eq(
        (await callback(cart([p1, 1]), { customer: { name: 'x'.repeat(101) } })).status,
        400,
        'long name',
      );
      eq(await bstock(place.id, p1.variants[0].id), 8, 'none of the failed sales took stock');
      eq(
        (await tb) &&
          (
            await as(tb)('POST', '/pos/sales', {
              clientId: uid(),
              items: cart([p1, 2]),
              payments: [{ method: 'cash', amount: 4000 }],
            })
          ).json.details?.code,
        'short_stock',
        'branch B has only 1',
      );
      eq((await as(ta)('POST', '/pos/sales', 'not json')).status >= 400, true, 'bad body');
    },
  );

  await step(page, 'payments: card, wallet, split with cash and change, a zero bill', async () => {
    const stockNow = await bstock(place.id, p2.variants[0].id);
    let currentSale = await sale(ta, cart([p2, 2]), {
      payments: [{ method: 'card', amount: 1000, reference: 'AUTH 7781' }],
    });
    eq(currentSale.status, 201, JSON.stringify(currentSale.json));
    eq(currentSale.json.receipt.payments[0].method, 'card', 'card');
    eq(currentSale.json.receipt.payments[0].reference, 'AUTH 7781', 'reference');
    eq(currentSale.json.receipt.change_due, 0, 'no change on a card');
    currentSale = await sale(ta, cart([p2, 1]), { payments: [{ method: 'wallet', amount: 500 }] });
    eq(currentSale.status, 201, 'wallet');
    eq(currentSale.json.receipt.payments[0].method, 'wallet', 'wallet');
    currentSale = await sale(ta, cart([p1, 1]), {
      payments: [
        { method: 'card', amount: 1200 },
        { method: 'cash', amount: 1000 },
      ],
    });
    eq(currentSale.status, 201, JSON.stringify(currentSale.json));
    eq(currentSale.json.receipt.payments.length, 2, 'two lines');
    eq(currentSale.json.receipt.change_due, 200, 'change comes out of the cash');
    eq(
      currentSale.json.receipt.payments.reduce(
        (currentTotal, payment) => currentTotal + payment.amount,
        0,
      ),
      2000,
      'payments add up',
    );
    eq(
      (await api.call('GET', `/admin/orders?q=${currentSale.json.receipt.order_number}`)).json
        .items[0].payment_method,
      'split',
      'order says split',
    );
    currentSale = await sale(ta, cart([p2, 1]), {
      payments: [
        { method: 'card', amount: 300 },
        { method: 'cash', amount: 100 },
      ],
    });
    eq(currentSale.status, 400, 'split that does not cover it');
    eq(currentSale.json.details?.code, 'short_payment', 'code');
    eq(await bstock(place.id, p2.variants[0].id), stockNow - 3, 'stock only for the real sales');
    const sh = (await as(ta)('GET', '/pos/shift')).json.shift;
    eq(sh.by_method.card, 1000 + 1200, 'card total');
    eq(sh.by_method.wallet, 500, 'wallet total');
    eq(sh.by_method.cash, 4500 + 800, 'cash total net of change');
  });

  await step(
    page,
    "discounts and coupon: promotions, the cashier's own discount within the limit, above it needs the manager PIN",
    async () => {
      const code = `T${RUN.slice(-5).toUpperCase()}`;
      eq(
        (
          await api.call('POST', '/admin/discounts', {
            kind: 'order',
            name: `Till coupon ${RUN}`,
            type: 'percent',
            value: 10,
            code,
            is_active: true,
          })
        ).status,
        201,
        'coupon',
      );
      let response = await as(ta)('POST', '/pos/quote', {
        items: cart([p1, 1]),
        couponCode: code.toLowerCase(),
      });
      eq(response.json.total, 1800, '10% off with the coupon');
      eq(response.json.applied.length, 1, 'shown');
      eq(
        (await as(ta)('POST', '/pos/quote', { items: cart([p1, 1]), couponCode: 'NOSUCHCODE' }))
          .status,
        400,
        'unknown coupon',
      );
      response = await as(ta)('POST', '/pos/quote', {
        items: cart([p1, 1]),
        discount: { type: 'percent', value: 10 },
      });
      eq(response.json.total, 1800, '10% is inside the limit');
      eq(response.json.manual_discount, 200, 'amount');
      response = await as(ta)('POST', '/pos/quote', {
        items: cart([p1, 1]),
        discount: { type: 'amount', value: 200 },
      });
      eq(response.json.total, 1800, 'amount discount');
      response = await as(ta)('POST', '/pos/quote', {
        items: cart([p1, 1]),
        couponCode: code,
        discount: { type: 'percent', value: 10 },
      });
      eq(response.json.total, 1620, 'coupon first, then 10% of what is left');
      response = await as(ta)('POST', '/pos/quote', {
        items: cart([p1, 1]),
        discount: { type: 'percent', value: 20 },
      });
      eq(response.json.ok, false, 'a quote reports it');
      eq(response.json.details?.code, 'needs_manager', 'needs approval');
      for (const item of [
        { type: 'percent', value: 101 },
        { type: 'percent', value: -1 },
        { type: 'amount', value: 2001 },
        { type: 'weird', value: 5 },
        { type: 'percent', value: 1.5 },
      ])
        eq(
          (await as(ta)('POST', '/pos/quote', { items: cart([p1, 1]), discount: item })).ok ===
            false ||
            (await as(ta)('POST', '/pos/quote', { items: cart([p1, 1]), discount: item }))
              .status === 400,
          true,
          `discount ${JSON.stringify(item)}`,
        );
      response = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 10 },
        payments: [{ method: 'cash', amount: 1800 }],
      });
      eq(response.status, 201, JSON.stringify(response.json));
      eq(response.json.receipt.total, 1800, 'sold at the discount');
      eq(response.json.receipt.manual_discount, 200, 'recorded');
      eq(
        response.json.receipt.discount_note.some((item) => /cashier/i.test(item.name)),
        true,
        'shown on the slip',
      );
      response = await sale(ta, cart([p1, 1]), {
        couponCode: code,
        payments: [{ method: 'cash', amount: 1800 }],
      });
      eq(response.status, 201, 'coupon sale');
      eq(response.json.receipt.total, 1800, 'coupon total');
      response = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 20 },
        payments: [{ method: 'cash', amount: 1600 }],
      });
      eq(response.status, 403, 'above the limit');
      eq(response.json.details?.code, 'needs_manager', 'asks for the PIN');
      response = await sale(tb, cart([p1, 1]), {
        discount: { type: 'percent', value: 1 },
        payments: [{ method: 'cash', amount: 2000 }],
      });
      eq(response.json.details?.code, 'needs_manager', 'a 0% cashier cannot discount at all');
    },
  );

  await step(
    page,
    'discount limits: a store-wide maximum and products that may not be discounted',
    async () => {
      const quoteOf = (items, discount) => as(ta)('POST', '/pos/quote', { items, discount });
      const rule = (product, pct) =>
        api.call('PUT', `/admin/pos/discount-rules/${product.id}`, { max_pct: pct });
      eq(
        (await api.call('PUT', '/admin/pos/settings', { max_discount_pct: 150 })).status,
        400,
        'store limit over 100',
      );
      eq(
        (await api.call('PUT', '/admin/pos/settings', { max_discount_pct: -1 })).status,
        400,
        'store limit under 0',
      );
      eq((await rule({ id: 'nope' }, 5)).status, 404, 'unknown product');
      eq((await rule(p1, 101)).status, 400, 'product limit over 100');
      // a product that must never be discounted
      let response = await rule(p1, 0);
      eq(response.status, 200, JSON.stringify(response.json));
      ok(
        response.json.rules.some((item) => item.product_id === p1.id && item.max_pct === 0),
        'listed',
      );
      response = await quoteOf(cart([p1, 1]), { type: 'percent', value: 5 });
      eq(response.status, 400, 'blocked product cannot be discounted');
      ok(/cannot be discounted/i.test(response.json.error), response.json.error);
      response = await quoteOf(cart([p1, 1]));
      eq(response.json.lines[0].max_discount_pct, 0, 'the till is told');
      // a mixed bill: only the discountable part counts (p2 is 500, 10% of it is 50)
      response = await quoteOf(cart([p1, 1], [p2, 1]), { type: 'amount', value: 50 });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.total, 2450, 'discount taken off the other product');
      eq(response.json.discount_room.amount, 500, 'room is the whole of p2');
      response = await quoteOf(cart([p1, 1], [p2, 1]), { type: 'amount', value: 501 });
      eq(response.status, 400, 'more than the discountable part');
      // a small limit on one product
      eq((await rule(p1, 5)).status, 200, 'limit 5');
      eq(
        (await quoteOf(cart([p1, 1]), { type: 'percent', value: 5 })).json.total,
        1900,
        '5% is inside the product limit',
      );
      eq(
        (await quoteOf(cart([p1, 1]), { type: 'percent', value: 6 })).status,
        400,
        '6% is over the product limit',
      );
      // removing the rule gives the store limit back
      eq(
        (await rule(p1, null)).json.rules.some((item) => item.product_id === p1.id),
        false,
        'removed',
      );
      eq(
        (await quoteOf(cart([p1, 1]), { type: 'percent', value: 10 })).json.total,
        1800,
        'back to the cashier limit',
      );
      // store-wide maximum
      eq(
        (await api.call('PUT', '/admin/pos/settings', { max_discount_pct: 8 })).status,
        200,
        'store 8%',
      );
      eq((await as(ta)('GET', '/pos/me')).json.settings.max_discount_pct, 8, 'the till is told');
      response = await quoteOf(cart([p1, 1]), { type: 'percent', value: 10 });
      eq(response.status, 400, '10% is over the shop maximum');
      ok(/8%/.test(response.json.error), response.json.error);
      eq(
        (await quoteOf(cart([p1, 1]), { type: 'percent', value: 8 })).json.total,
        1840,
        '8% is allowed',
      );
      eq(
        (await api.call('PUT', '/admin/pos/settings', { max_discount_pct: 100 })).status,
        200,
        'reset',
      );
    },
  );

  await step(
    page,
    'the manager PIN: needs to be set, checked, wrong tries lock it for a while',
    async () => {
      let currentSale = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 20 },
        managerPin: '1234',
        payments: [{ method: 'cash', amount: 1600 }],
      });
      eq(currentSale.status, 403, 'no PIN set yet');
      ok(
        currentSale.json.details?.code !== undefined || /PIN/i.test(currentSale.json.error),
        currentSale.json.error,
      );
      for (const item of ['12', '123456789', 'abcd', '12 34'])
        eq(
          (await api.call('PUT', '/admin/pos/settings', { managerPin: item })).status,
          400,
          `bad PIN ${item}`,
        );
      eq(
        (await api.call('PUT', '/admin/pos/settings', { paper: 'letter' })).status,
        400,
        'bad paper',
      );
      currentSale = await api.call('PUT', '/admin/pos/settings', {
        managerPin: pin,
        paper: '58mm',
        receipt_header: 'Moon Store\nNTN 1234567',
        receipt_footer: 'Exchange within 7 days',
      });
      eq(currentSale.status, 200, JSON.stringify(currentSale.json));
      eq(currentSale.json.settings.has_pin, true, 'PIN set');
      ok(
        !JSON.stringify(currentSale.json).includes(pin) && !('_hash' in currentSale.json.settings),
        'the PIN is never sent back',
      );
      const adm = (await api.call('GET', '/admin/pos')).json.settings;
      eq(adm.paper, '58mm', 'paper');
      eq(adm.receipt_footer, 'Exchange within 7 days', 'footer');
      const me = (await as(ta)('GET', '/pos/me')).json;
      eq(me.settings.manager_pin_set, true, 'till knows a PIN exists');
      ok(!JSON.stringify(me).includes('hash'), 'no hash at the till');
      currentSale = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 20 },
        managerPin: '0000',
        payments: [{ method: 'cash', amount: 1600 }],
      });
      eq(currentSale.status, 403, 'wrong PIN');
      ok(/PIN/i.test(currentSale.json.error), currentSale.json.error);
      currentSale = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 20 },
        managerPin: pin,
        payments: [{ method: 'cash', amount: 1600 }],
      });
      eq(currentSale.status, 201, JSON.stringify(currentSale.json));
      eq(currentSale.json.receipt.total, 1600, 'approved discount');
      eq(currentSale.json.receipt.manual_discount, 400, 'recorded');
      currentSale = await sale(ta, cart([p1, 1]), {
        discount: { type: 'amount', value: 2000 },
        managerPin: pin,
        payments: [],
      });
      eq(currentSale.status, 201, JSON.stringify(currentSale.json));
      eq(currentSale.json.receipt.total, 0, 'a free item (100% approved) needs no payment');
      eq(currentSale.json.receipt.payments.length, 0, 'no payment lines');
      for (let index = 0; index < 5; index++)
        await sale(tb, cart([p1, 1]), {
          discount: { type: 'percent', value: 50 },
          managerPin: '9999',
          payments: [{ method: 'cash', amount: 1000 }],
        });
      currentSale = await sale(tb, cart([p1, 1]), {
        discount: { type: 'percent', value: 50 },
        managerPin: pin,
        payments: [{ method: 'cash', amount: 1000 }],
      });
      eq(currentSale.status, 403, 'locked after repeated wrong tries');
      eq(currentSale.json.details?.code, 'pin_locked', 'lock code');
      currentSale = await sale(ta, cart([p1, 1]), {
        discount: { type: 'percent', value: 20 },
        managerPin: pin,
        payments: [{ method: 'cash', amount: 1600 }],
      });
      eq(currentSale.status, 201, 'another cashier is not locked');
      sql('DELETE FROM pos_pin_fails;');
      eq(
        (await api.call('PUT', '/admin/pos/settings', { clearPin: true })).json.settings.has_pin,
        false,
        'PIN removed',
      );
      eq(
        (await api.call('PUT', '/admin/pos/settings', { managerPin: pin, paper: '80mm' })).status,
        200,
        'set again',
      );
    },
  );

  await step(
    page,
    'held carts: hold, list, resume once, delete, shared by the branch, limited',
    async () => {
      let response = await as(ta)('POST', '/pos/holds', {
        items: cart([p1, 2], [p2, 1]),
        label: 'Lady in red',
        discount: { type: 'percent', value: 5 },
        couponCode: 'X',
        customer: { name: 'Sara', phone: '0300 111' },
      });
      eq(response.status, 201, JSON.stringify(response.json));
      const h1 = response.json.id;
      eq((await as(ta)('POST', '/pos/holds', { items: [] })).status, 400, 'empty cart');
      eq((await as(ta)('POST', '/pos/holds', { items: cart([p1, 0]) })).status, 400, 'bad qty');
      response = await as(tb)('GET', '/pos/holds');
      eq(response.json.items.length, 0, "branch B does not see A's holds");
      response = await as(ta)('GET', '/pos/holds');
      eq(response.json.items.length, 1, 'listed');
      eq(response.json.items[0].label, 'Lady in red', 'label');
      eq(response.json.items[0].count, 3, 'item count');
      eq(
        (await as(tb)('POST', `/pos/holds/${h1}/resume`)).status,
        404,
        'another branch cannot resume it',
      );
      eq((await as(tb)('DELETE', `/pos/holds/${h1}`)).status, 404, 'nor delete it');
      response = await as(ta)('POST', `/pos/holds/${h1}/resume`);
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.cart.items.length, 2, 'cart back');
      eq(response.json.cart.discount.value, 5, 'discount back');
      eq(response.json.cart.customer.name, 'Sara', 'customer back');
      eq(
        response.json.lines.find((line) => line.variant_id === p1.variants[0].id).price,
        2000,
        'current price comes with it',
      );
      eq(
        (await as(ta)('POST', `/pos/holds/${h1}/resume`)).status,
        404,
        'resumed once only (a second till cannot get it too)',
      );
      eq((await as(ta)('GET', '/pos/holds')).json.items.length, 0, 'gone from the list');
      response = await as(ta)('POST', '/pos/holds', { items: cart([p2, 1]) });
      await as(ta)('DELETE', `/pos/holds/${response.json.id}`);
      eq((await as(ta)('GET', '/pos/holds')).json.items.length, 0, 'deleted');
      eq((await as(ta)('DELETE', `/pos/holds/${response.json.id}`)).status, 404, 'deleting twice');
      for (let index = 0; index < 30; index++)
        await as(ta)('POST', '/pos/holds', { items: cart([p2, 1]) });
      eq((await as(ta)('POST', '/pos/holds', { items: cart([p2, 1]) })).status, 400, 'limit of 30');
      sql('DELETE FROM pos_holds;');
    },
  );

  await step(page, 'counter sales are protected from the normal order tools', async () => {
    const currentSale = await sale(ta, cart([p2, 1]), {
      payments: [{ method: 'cash', amount: 500 }],
    });
    const oid = currentSale.json.receipt.id;
    for (const st of ['cancelled', 'shipped', 'returned'])
      eq(
        (await api.call('PATCH', `/admin/orders/${oid}/status`, { status: st })).status,
        400,
        `status ${st}`,
      );
    eq(
      (await api.call('POST', `/admin/orders/${oid}/returns`, { items: [] })).status >= 400,
      true,
      'no online return',
    );
    eq(
      (await api.call('PATCH', `/admin/orders/${oid}/branch`, { branchId: Block.id })).status >=
        400,
      true,
      'cannot be moved',
    );
    eq(
      (await api.call('GET', '/admin/orders?limit=100')).json.items.some((item) => item.id === oid),
      true,
      'but it is listed for the owner',
    );
    const stf = await api.call('POST', `/admin/branches/${place.id}/staff`, {
      name: 'Branch Sana',
      email: `pos.staff.${RUN}@example.com`,
      phone: '03001230000',
      password: 'Passw0rd!x',
    });
    eq(stf.status, 201, JSON.stringify(stf.json));
    const stok = (await login(`pos.staff.${RUN}@example.com`)).token;
    ok(
      !(await as(stok)('GET', '/branch/orders?limit=100')).json.items.some(
        (item) => item.id === oid,
      ),
      "not in the branch app's order list",
    );
    eq((await as(stok)('GET', `/branch/orders/${oid}`)).status >= 400, true, 'nor openable there');
    eq((await as(stok)('GET', '/pos/me')).status, 403, 'branch staff cannot use the till');
    const sid = stf.json.staff?.id || stf.json.user?.id;
    if (sid) await api.call('DELETE', `/admin/branches/${place.id}/staff/${sid}`);
  });

  let R1;
  await step(
    page,
    'refunds: partial and full, over-refund blocked, same-way only, reason needed, restock on/off',
    async () => {
      await api.call('PUT', `/admin/branches/${place.id}/stock`, {
        items: [
          { variantId: p1.variants[0].id, stock: 30 },
          { variantId: p2.variants[0].id, stock: 30 },
        ],
      });
      const s1 = await sale(ta, cart([p1, 3], [p2, 2]), {
        payments: [{ method: 'cash', amount: 7000 }],
      });
      R1 = s1.json.receipt;
      const it = (id) => R1.items.find((item) => item.name.includes(id));
      const stock0 = { p1: await bstock(place.id, p1.variants[0].id), t: await total(p1.slug) };
      const refund = (id, body) => as(ta)('POST', `/pos/sales/${id}/refund`, body);
      const line = (name, qty) => ({ orderItemId: it(name).id, qty });
      eq(
        (await refund(R1.id, { items: [line('Tee', 1)], method: 'cash', reason: '' })).status,
        400,
        'reason is required',
      );
      eq(
        (await refund(R1.id, { items: [line('Tee', 1)], method: 'card', reason: 'x'.repeat(2) }))
          .status,
        400,
        'a cash sale cannot be refunded to a card',
      );
      eq(
        (await refund(R1.id, { items: [line('Tee', 1)], method: 'bitcoin', reason: 'Wrong size' }))
          .status,
        400,
        'bad method',
      );
      eq(
        (await refund(R1.id, { items: [], method: 'cash', reason: 'Wrong size' })).status,
        400,
        'nothing chosen',
      );
      eq(
        (await refund(R1.id, { items: [line('Tee', 4)], method: 'cash', reason: 'Wrong size' }))
          .status,
        400,
        'more than was bought',
      );
      eq(
        (await refund(R1.id, { items: [line('Tee', 0)], method: 'cash', reason: 'Wrong size' }))
          .status,
        400,
        'zero',
      );
      eq(
        (
          await refund(R1.id, {
            items: [{ orderItemId: 'nope', qty: 1 }],
            method: 'cash',
            reason: 'Wrong size',
          })
        ).status,
        400,
        'not on this sale',
      );
      eq(
        (await refund('nope', { items: [line('Tee', 1)], method: 'cash', reason: 'Wrong size' }))
          .status,
        404,
        'no such sale',
      );
      let currentRefund = await refund(R1.id, {
        items: [line('Tee', 1)],
        method: 'cash',
        reason: 'Wrong size',
      });
      eq(currentRefund.status, 201, JSON.stringify(currentRefund.json));
      eq(currentRefund.json.refund.amount, 2000, 'one tee back');
      eq(currentRefund.json.receipt.status !== 'returned', true, 'not fully refunded yet');
      eq(await bstock(place.id, p1.variants[0].id), stock0.p1 + 1, 'back on the shelf');
      eq(await total(p1.slug), stock0.t + 1, 'and in the shop total');
      eq(
        currentRefund.json.receipt.items.find((item) => item.name.includes('Tee')).refunded_qty,
        1,
        'receipt shows it',
      );
      currentRefund = await refund(R1.id, {
        items: [line('Tee', 3)],
        method: 'cash',
        reason: 'Wrong size',
      });
      eq(currentRefund.status, 400, 'only 2 left');
      ok(/2/.test(currentRefund.json.error), currentRefund.json.error);
      currentRefund = await refund(R1.id, {
        items: [line('Tee', 1)],
        method: 'cash',
        reason: 'Damaged',
        restock: false,
      });
      eq(currentRefund.status, 201, 'no restock');
      eq(await bstock(place.id, p1.variants[0].id), stock0.p1 + 1, 'damaged goods do not go back');
      currentRefund = await refund(R1.id, {
        items: [line('Tee', 1), line('Cap', 2)],
        method: 'cash',
        reason: 'Customer changed mind',
      });
      eq(currentRefund.status, 201, JSON.stringify(currentRefund.json));
      eq(currentRefund.json.receipt.status, 'returned', 'fully refunded');
      eq(currentRefund.json.receipt.refunded_total, 7000, 'all money back');
      eq(
        (await refund(R1.id, { items: [line('Tee', 1)], method: 'cash', reason: 'again' })).status,
        400,
        'nothing left to refund',
      );
      eq(
        (
          await as(tb)('POST', `/pos/sales/${R1.id}/refund`, {
            items: [line('Tee', 1)],
            method: 'cash',
            reason: 'cross branch',
          })
        ).status,
        404,
        "another branch's sale is invisible",
      );
      eq((await as(tb)('GET', `/pos/sales/${R1.id}`)).status, 404, 'cannot even read it');
      eq(
        (await api.call('GET', `/admin/orders?q=${R1.order_number}`)).json.items[0].status,
        'returned',
        'the owner sees it as returned',
      );
    },
  );

  await step(
    page,
    'refund money rules: discount share, rounding, PIN when the cashier may not refund, shift cash',
    async () => {
      const currentSale = await sale(ta, cart([p2, 3]), {
        discount: { type: 'amount', value: 100 },
        payments: [{ method: 'card', amount: 1400 }],
      });
      eq(currentSale.status, 201, JSON.stringify(currentSale.json));
      const rc = currentSale.json.receipt;
      const it = rc.items[0].id;
      const refund = (text, body) => as(text)('POST', `/pos/sales/${rc.id}/refund`, body);
      eq(
        (
          await refund(ta, {
            items: [{ orderItemId: it, qty: 1 }],
            method: 'cash',
            reason: 'Wrong item',
          })
        ).status,
        400,
        'a card sale goes back to the card',
      );
      let currentRefund = await refund(ta, {
        items: [{ orderItemId: it, qty: 1 }],
        method: 'card',
        reason: 'Wrong item',
      });
      eq(currentRefund.json.refund.amount, 466, 'a share of the discount is taken off');
      currentRefund = await refund(ta, {
        items: [{ orderItemId: it, qty: 1 }],
        method: 'card',
        reason: 'Wrong item',
      });
      eq(currentRefund.json.refund.amount, 466, 'second');
      currentRefund = await refund(ta, {
        items: [{ orderItemId: it, qty: 1 }],
        method: 'card',
        reason: 'Wrong item',
      });
      eq(currentRefund.json.refund.amount, 468, 'the last one gets the rest, so no coin is lost');
      eq(currentRefund.json.receipt.refunded_total, 1400, 'exactly what was paid');
      const s2 = await sale(tb, cart([p1, 1]), { payments: [{ method: 'cash', amount: 2000 }] });
      eq(s2.status, 201, JSON.stringify(s2.json));
      const body = {
        items: [{ orderItemId: s2.json.receipt.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'Faulty zip',
      };
      let response = await as(tb)('POST', `/pos/sales/${s2.json.receipt.id}/refund`, body);
      eq(response.status, 403, 'this cashier needs approval');
      eq(response.json.details?.code, 'needs_manager', 'code');
      eq(response.json.details?.reason, 'refund', 'reason');
      response = await as(tb)('POST', `/pos/sales/${s2.json.receipt.id}/refund`, {
        ...body,
        managerPin: '0000',
      });
      eq(response.status, 403, 'wrong PIN');
      const before = (await as(tb)('GET', '/pos/shift')).json.shift;
      response = await as(tb)('POST', `/pos/sales/${s2.json.receipt.id}/refund`, {
        ...body,
        managerPin: pin,
      });
      eq(response.status, 201, JSON.stringify(response.json));
      const after = (await as(tb)('GET', '/pos/shift')).json.shift;
      eq(after.expected_cash, before.expected_cash - 2000, 'cash refund leaves the drawer');
      eq(after.refunds_total, 2000, 'refunds counted');
      eq(after.refunds_by_method.cash, 2000, 'by method');
      const cardRefund = (await as(ta)('GET', '/pos/shift')).json.shift;
      eq(cardRefund.refunds_by_method.card, 1400, 'a card refund does not touch the drawer');
      eq(
        cardRefund.expected_cash ===
          5000 + cardRefund.by_method.cash - cardRefund.refunds_by_method.cash,
        true,
        'expected = opening + cash in - cash out',
      );
      eq(
        (
          await as(ta)('POST', `/pos/sales/${rc.id}/refund`, {
            items: [{ orderItemId: it, qty: 1 }],
            method: 'card',
            reason: 'again',
          })
        ).status,
        400,
        'fully refunded already',
      );
    },
  );

  await step(
    page,
    'sales list: this shift, the branch, search; a fresh shift starts empty',
    async () => {
      const response = await as(ta)('GET', '/pos/sales?scope=shift&limit=100');
      ok(response.json.items.length >= 8, `shift sales ${response.json.items.length}`);
      ok(
        response.json.items.every((item) => item.order_number),
        'numbers',
      );
      const one = response.json.items[0];
      eq(
        (await as(ta)('GET', `/pos/sales?scope=shift&q=${one.order_number}`)).json.items.length,
        1,
        'search by number',
      );
      eq(
        (await as(tb)('GET', `/pos/sales?scope=branch&q=${one.order_number}`)).json.items.length,
        0,
        'another branch does not see it',
      );
      eq(
        (await as(ta)('GET', '/pos/sales?scope=branch&limit=2&page=1')).json.items.length,
        2,
        'paging',
      );
      eq(
        (await as(ta)('GET', `/pos/sales/${one.id}`)).json.receipt.order_number,
        one.order_number,
        'receipt',
      );
      ok(
        (await as(ta)('GET', '/pos/sales?scope=branch&limit=1')).json.total >=
          response.json.items.length,
        'branch total',
      );
      eq((await as(ta)('GET', '/pos/sales?scope=%25')).status, 200, 'odd scope is harmless');
    },
  );

  await step(
    page,
    'two tills at once: the last item sells once, and one item cannot be refunded twice',
    async () => {
      await api.call('PUT', `/admin/branches/${place.id}/stock`, {
        items: [{ variantId: p3.variants[0].id, stock: 1 }],
      });
      const t0 = await total(p3.slug);
      const pay = [{ method: 'cash', amount: 1000 }];
      const rs = await Promise.all([
        sale(ta, cart([p3, 1]), { payments: pay }),
        sale(ta, cart([p3, 1]), { payments: pay }),
      ]);
      eq(
        rs.filter((item) => item.status === 201).length,
        1,
        `exactly one wins: ${rs.map((item) => item.status)}`,
      );
      eq(rs.find((item) => item.status !== 201).status, 400, 'the other is told it ran out');
      eq(await bstock(place.id, p3.variants[0].id), 0, 'never negative');
      eq(await total(p3.slug), t0 - 1, 'total moved once');
      const { receipt } = rs.find((item) => item.status === 201).json;
      const body = {
        items: [{ orderItemId: receipt.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'Double tap',
      };
      const fs = await Promise.all([
        as(ta)('POST', `/pos/sales/${receipt.id}/refund`, body),
        as(ta)('POST', `/pos/sales/${receipt.id}/refund`, body),
      ]);
      eq(
        fs.filter((item) => item.status === 201).length,
        1,
        `one refund: ${fs.map((item) => item.status)}`,
      );
      eq(await bstock(place.id, p3.variants[0].id), 1, 'restocked once');
      eq(
        (await as(ta)('GET', `/pos/sales/${receipt.id}`)).json.receipt.refunded_total,
        1000,
        'refunded once',
      );
    },
  );

  await step(
    page,
    'closing a shift: counted vs expected, a note is needed for a difference, then the next shift is fresh',
    async () => {
      const live = (await as(ta)('GET', '/pos/shift')).json.shift;
      let response = await as(ta)('POST', '/pos/shift/close', {
        countedCash: live.expected_cash - 150,
      });
      eq(response.status, 400, 'short without a note');
      eq(response.json.details?.code, 'note_required', 'code');
      eq(response.json.details?.difference, -150, 'difference');
      eq(response.json.details?.expected, live.expected_cash, 'expected');
      for (const item of [-1, 'abc', 1.5, undefined])
        eq(
          (await as(ta)('POST', '/pos/shift/close', { countedCash: item, note: 'x' })).status,
          400,
          `counted ${item}`,
        );
      eq(
        (
          await as(ta)('POST', '/pos/shift/close', {
            countedCash: live.expected_cash - 150,
            note: 'x'.repeat(301),
          })
        ).status,
        400,
        'note too long',
      );
      response = await as(ta)('POST', '/pos/shift/close', {
        countedCash: live.expected_cash - 150,
        note: 'Gave change to a delivery boy',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.shift.difference, -150, 'short by 150');
      eq(response.json.shift.status, 'closed', 'closed');
      eq(response.json.shift.expected_cash, live.expected_cash, 'expected frozen');
      eq(
        (await as(ta)('POST', '/pos/shift/close', { countedCash: 0, note: 'x' })).status,
        409,
        'closed already',
      );
      eq(
        (await sale(ta, cart([p2, 1]))).json.details?.code,
        'no_shift',
        'cannot sell after closing',
      );
      eq((await as(ta)('GET', '/pos/me')).json.shift, null, 'no open shift');
      response = await as(ta)('POST', '/pos/shift/open', { openingCash: 1000 });
      eq(response.status, 201, 'a new shift');
      eq(response.json.shift.sales_count, 0, 'fresh');
      eq(response.json.shift.expected_cash, 1000, 'starts from the new opening cash');
      eq(
        (await as(ta)('GET', '/pos/sales?scope=shift')).json.items.length,
        0,
        'the list starts empty',
      );
      const bl = (await as(tb)('GET', '/pos/shift')).json.shift;
      response = await as(tb)('POST', '/pos/shift/close', { countedCash: bl.expected_cash + 100 });
      eq(response.status, 400, 'over without a note');
      eq(response.json.details?.difference, 100, 'over by 100');
      response = await as(tb)('POST', '/pos/shift/close', { countedCash: bl.expected_cash });
      eq(response.status, 200, 'an exact count needs no note');
      eq(response.json.shift.difference, 0, 'zero');
      await as(tb)('POST', '/pos/shift/open', { openingCash: 200 });
    },
  );

  await step(
    page,
    'reports: totals, methods, refunds, per day / cashier / branch, date checks',
    async () => {
      const day = new Date().toISOString().slice(0, 10);
      let response = await api.call('GET', `/admin/pos/report?from=${day}&to=${day}&tz=0`);
      eq(response.status, 200, JSON.stringify(response.json));
      const { totals } = response.json;
      ok(totals.sales_count >= 9, `sales ${totals.sales_count}`);
      eq(totals.net, totals.gross - totals.refunds, 'net');
      eq(totals.average_sale, Math.round(totals.gross / totals.sales_count), 'average');
      eq(
        totals.by_method.cash + totals.by_method.card + totals.by_method.wallet,
        totals.gross,
        'methods add up to the takings',
      );
      eq(totals.refunds, 7000 + 1400 + 2000 + 1000, 'refunds');
      eq(totals.refunds_by_method.card, 1400, 'card refunds');
      eq(response.json.days.length, 1, 'one day');
      eq(response.json.days[0].net, totals.net, 'day net');
      eq(response.json.cashiers.length, 2, 'two cashiers');
      eq(
        response.json.cashiers.reduce((currentTotal, cashier) => currentTotal + cashier.net, 0),
        totals.net,
        'cashier nets add up',
      );
      eq(response.json.branches.length, 2, 'two branches');
      ok(response.json.shifts.length >= 3, 'shifts listed');
      eq(
        response.json.shifts.find(
          (shift) => shift.cashier_id === cA.id && shift.status === 'closed',
        ).difference,
        -150,
        'closed shift difference',
      );
      eq(response.json.open_shifts, 2, 'two shifts open');
      response = await api.call(
        'GET',
        `/admin/pos/report?from=${day}&to=${day}&tz=0&branch=${Block.id}`,
      );
      eq(response.json.branches.length, 1, 'filtered to a branch');
      ok(response.json.totals.gross < totals.gross, 'smaller');
      const far = await api.call('GET', '/admin/pos/report?from=2001-01-01&to=2001-01-02&tz=0');
      eq(far.json.totals.sales_count, 0, 'a quiet period');
      eq(far.json.days.length, 0, 'no days');
      eq(
        (await api.call('GET', '/admin/pos/report?from=2026-02-01&to=2026-01-01')).status,
        400,
        'start after end',
      );
      eq(
        (await api.call('GET', '/admin/pos/report?from=2025-01-01&to=2025-06-01')).status,
        200,
        'five months is fine',
      );
      eq(
        (await api.call('GET', '/admin/pos/report?from=2025-01-01&to=2025-12-31')).status,
        200,
        'a full year is fine',
      );
      eq(
        (await api.call('GET', '/admin/pos/report?from=2024-01-01&to=2025-06-01')).status,
        400,
        'more than a year',
      );
      {
        const yr = (
          await api.call('GET', '/admin/pos/report?from=2020-01-01&to=2020-12-31&shift_page=9999')
        ).json;
        eq(yr.shifts_per_page, 20, 'shifts are paged');
        eq(yr.shifts_page, 1, 'a page past the end falls back');
        eq(yr.shifts_total, 0, 'no shifts that year');
      }
      eq(
        (await api.call('GET', '/admin/pos/report?from=junk&to=junk')).status,
        200,
        'junk dates fall back to today',
      );
      const edge = await api.call('GET', `/admin/pos/report?from=${day}&to=${day}&tz=840`);
      eq(edge.status, 200, 'time zone');
      eq((await as(ta)('GET', '/admin/pos/report')).status, 403, 'cashiers cannot read reports');
      eq(
        (await api.call('GET', '/admin/pos/report', null, { auth: false })).status,
        401,
        'signed out',
      );
    },
  );

  await step(
    page,
    'the owner can close a forgotten shift; a branch with an open shift cannot be deleted or have its cashier moved',
    async () => {
      const sh = (
        await api.call(
          'GET',
          `/admin/pos/report?from=${new Date().toISOString().slice(0, 10)}&to=${new Date().toISOString().slice(0, 10)}&tz=0`,
        )
      ).json.shifts.find((shift) => shift.cashier_id === cB.id && shift.status === 'open');
      eq(
        (await api.call('DELETE', `/admin/branches/${Block.id}`)).status,
        409,
        'branch with an open shift',
      );
      eq(
        (await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { branchId: place.id })).status,
        409,
        'cashier with an open shift cannot move',
      );
      let response = await api.call('POST', `/admin/pos/shifts/${sh.id}/close`, {
        countedCash: 50,
      });
      eq(response.status, 400, 'a difference needs a note');
      response = await api.call('POST', `/admin/pos/shifts/${sh.id}/close`, {
        countedCash: sh.expected_cash,
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(
        (await api.call('POST', `/admin/pos/shifts/${sh.id}/close`, { countedCash: 0, note: 'x' }))
          .status,
        409,
        'once only',
      );
      eq(
        (await api.call('POST', '/admin/pos/shifts/nope/close', { countedCash: 0 })).status,
        404,
        'unknown shift',
      );
      eq(
        (await sale(tb, cart([p1, 1]))).json.details?.code,
        'no_shift',
        'the cashier is asked to open a new one',
      );
      eq(
        (await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { branchId: place.id })).status,
        200,
        'now it can move',
      );
      await api.call('PUT', `/admin/pos/cashiers/${cB.id}`, { branchId: Block.id });
    },
  );

  await step(
    page,
    'access ends when it should: paused branch, removed cashier, till switched off',
    async () => {
      await as(tb)('POST', '/pos/shift/open', { openingCash: 0 });
      eq(
        (await api.call('PUT', `/admin/branches/${Block.id}`, { is_active: false })).status,
        200,
        'pause B',
      );
      eq((await as(tb)('GET', '/pos/me')).status, 403, 'a paused branch cannot sell');
      await api.call('PUT', `/admin/branches/${Block.id}`, { is_active: true });
      eq((await as(tb)('GET', '/pos/me')).status, 200, 'and can again');
      const sh = (await as(tb)('GET', '/pos/shift')).json.shift;
      await as(tb)('POST', '/pos/shift/close', { countedCash: sh.expected_cash });
      eq((await api.call('DELETE', `/admin/pos/cashiers/${cB.id}`)).status, 200, 'removed');
      eq((await as(tb)('GET', '/pos/me')).status >= 401, true, 'the old token stops working');
      eq((await login(cB.email).catch(() => ({}))).token ?? null, null, 'cannot log in again');
      eq(
        (await api.call('POST', '/admin/pos/cashiers', cashierBody('e', Block.id))).status,
        201,
        'room under the limit again',
      );
      sql('UPDATE store_pos SET pos_enabled = 0;');
      eq((await as(ta)('GET', '/pos/me')).status, 404, 'switched off: the till stops');
      eq((await api.call('GET', '/settings?parts=all')).json.pos, false, 'shop knows');
      eq((await as(ta)('GET', '/admin/orders')).status, 403, 'still no admin');
      sql(`UPDATE store_pos SET pos_enabled = 1;`);
      eq((await as(ta)('GET', '/pos/me')).status, 200, 'back on');
    },
  );

  await step(
    page,
    'owner in the browser: Till page, cashier list, receipt settings, barcode on the product form',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/pos');
      await page
        .getByRole('heading', { name: /Till \(POS\)/ })
        .first()
        .waitFor({ timeout: 8000 });
      await page.getByTestId('pos-report').waitFor({ timeout: 8000 });
      ok(money(await page.getByTestId('rep-net').innerText()) > 0, 'takings shown');
      await page.getByRole('button', { name: 'Cashiers' }).click();
      await page.getByText(cA.name).first().waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: 'Discounts' }).click();
      await page.getByTestId('pos-discounts').waitFor({ timeout: 5000 });
      await page.getByTestId('pos-max-discount').fill('15');
      await page.getByTestId('save-max-discount').click();
      await page.getByTestId('pos-rule-search').fill('Till');
      await page.getByTestId('pos-rule-add').first().waitFor({ timeout: 5000 });
      await page.getByTestId('pos-rule-add').first().click();
      await page.getByTestId('pos-rule').first().waitFor({ timeout: 5000 });
      if (process.env.E2E_SHOTS)
        await page.screenshot({
          path: `${process.env.E2E_SHOTS}/admin-discounts.png`,
          fullPage: true,
        });
      await page.getByRole('button', { name: 'Remove' }).first().click();
      await page.getByTestId('pos-max-discount').fill('100');
      await page.getByTestId('save-max-discount').click();
      await page.getByRole('button', { name: 'Receipt & PIN' }).click();
      await page.getByTestId('save-pos-settings').waitFor({ timeout: 5000 });
      await go(page, `/admin/products/${p1.id}`);
      eq(
        await page.getByTestId('variant-barcode').first().inputValue(),
        `${RUN}-111`,
        'the barcode is on the product form',
      );
      await go(page, '/admin/orders');
      await page.getByText('Counter sale').first().waitFor({ timeout: 8000 });
    },
  );

  await step(
    page,
    'the cashier in the browser: locked to the till, scan, sell with change, hold and resume, refund, close the shift',
    async () => {
      await page.evaluate(() => localStorage.clear());
      if (process.env.E2E_SHOTS)
        // screenshots only: give the items pictures so the till looks like a real shop
        await page.route('**/api/pos/items**', async (route) => {
          const response = await route.fetch();
          const data = await response.json();
          const hues = [12, 38, 150, 200, 265, 330];
          data.items = (data.items || []).map((item, index) => {
            const hue = hues[index % hues.length];
            const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${hue},75%,72%)'/><stop offset='1' stop-color='hsl(${hue + 30},70%,52%)'/></linearGradient></defs><rect width='120' height='120' fill='url(#g)'/><circle cx='60' cy='60' r='26' fill='white' fill-opacity='.45'/></svg>`;
            return { ...item, image: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` };
          });
          await route.fulfill({ response, json: data });
        });
      await api.call('PUT', `/admin/branches/${place.id}/stock`, {
        items: [
          { variantId: p1.variants[0].id, stock: 30 },
          { variantId: p2.variants[0].id, stock: 30 },
        ],
      });
      const before = await bstock(place.id, p1.variants[0].id);
      await go(page, '/login');
      await page.locator('input[type=email]').fill(cA.email);
      await page.locator('input[type=password]').fill('Passw0rd!x');
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/pos/, { timeout: 10000 });
      await page.getByTestId('pos').waitFor({ timeout: 8000 });
      for (const item of ['/admin', '/admin/orders', '/shop', '/branch', '/shopper']) {
        await go(page, item);
        await page.waitForURL(/\/pos$/, { timeout: 8000 });
      }
      await page.getByTestId('pos').waitFor({ timeout: 8000 });
      const search = page.getByTestId('pos-search');
      await search.fill('NOPE-0000');
      await search.press('Enter');
      await page.getByTestId('not-found').waitFor({ timeout: 5000 });
      await search.fill(`${RUN}-111`);
      await search.press('Enter');
      await page.getByTestId('cart-line').first().waitFor({ timeout: 5000 });
      eq(await page.getByTestId('not-found').count(), 0, 'the warning goes away');
      await search.fill(`${RUN}-111`);
      await search.press('Enter'); // the same item again = quantity 2
      await page.waitForFunction(
        () => document.querySelector('[data-testid=line-qty]')?.textContent === '2',
        null,
        { timeout: 5000 },
      );
      await search.fill(`${RUN}-222`);
      await search.press('Enter');
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid=cart-line]').length === 2,
        null,
        { timeout: 5000 },
      );
      await page.waitForFunction(
        () => /4,500/.test(document.querySelector('[data-testid=cart-total]')?.textContent || ''),
        null,
        { timeout: 5000 },
      );
      // the discount panel: quick percentages, the saving shown straight away
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/till-cart.png` });
      await page.getByTestId('open-discount').click();
      await page.getByTestId('discount-5').click();
      await page.waitForFunction(
        () =>
          /Customer saves/.test(
            document.querySelector('[data-testid=discount-saving]')?.textContent || '',
          ),
        null,
        { timeout: 5000 },
      );
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/till-discount.png` });
      await page.getByTestId('discount-clear').click();
      await page.getByTestId('discount-done').click();
      // hold, then bring it back
      await page.getByTestId('hold-cart').click();
      await page.waitForFunction(() => !document.querySelector('[data-testid=cart-line]'), null, {
        timeout: 5000,
      });
      await page.getByTestId('open-holds').click();
      await page.getByTestId('hold-row').first().waitFor({ timeout: 5000 });
      await page.getByTestId('resume-hold').first().click();
      await page.waitForFunction(
        () => document.querySelectorAll('[data-testid=cart-line]').length === 2,
        null,
        { timeout: 8000 },
      );
      // pay with too little cash, then enough
      await page.getByTestId('pos-pay').click();
      await page.getByTestId('pay-amount-0').fill('4000');
      ok(
        await page.getByTestId('pos-confirm-pay').isDisabled(),
        'cannot complete while the cash is short',
      );
      await page.getByTestId('pay-amount-0').fill('5000');
      await page.waitForFunction(
        () => /500/.test(document.querySelector('[data-testid=pay-change]')?.textContent || ''),
        null,
        { timeout: 5000 },
      );
      await page.getByTestId('pos-confirm-pay').click();
      await page.getByTestId('receipt').first().waitFor({ timeout: 8000 });
      await page.getByTestId('print-receipt').first().waitFor({ timeout: 5000 });
      await page.getByText(/Give change: .*500/).waitFor({ timeout: 5000 });
      eq(await bstock(place.id, p1.variants[0].id), before - 2, 'stock went down at this branch');
      await page.getByTestId('new-sale').click();
      // refund one tee from the sales list
      await page.getByTestId('open-sales').click();
      await page.getByTestId('sale-row').first().click();
      await page.getByTestId('start-refund').click();
      await page.locator('[data-testid^=refund-qty-]').first().fill('1');
      await page.getByTestId('refund-reason').fill('Wrong size');
      await page.getByTestId('confirm-refund').click();
      await toastSeen(page, 'Refunded');
      eq(
        await bstock(place.id, p1.variants[0].id),
        before - 1,
        'the refunded tee is back on the shelf',
      );
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      // close the shift
      await page.getByTestId('open-close-shift').click();
      const expected = money(await page.getByTestId('expected-cash').innerText());
      await page.getByTestId('counted-cash').fill(String(expected - 50));
      await page.getByTestId('shift-diff').waitFor({ timeout: 5000 });
      await page.getByTestId('confirm-close-shift').click();
      await page
        .getByText(/Why is it different|short by|note/i)
        .first()
        .waitFor({ timeout: 5000 });
      await page.getByTestId('shift-note').fill('Paid for tea');
      await page.getByTestId('confirm-close-shift').click();
      await page.getByTestId('shift-result').waitFor({ timeout: 8000 });
      await page.getByTestId('shift-done').click();
      await page.getByTestId('opening-cash').waitFor({ timeout: 8000 });
      await page.evaluate(() => localStorage.clear());
    },
  );

  sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;'); // the other sections run as an online-only store
});
