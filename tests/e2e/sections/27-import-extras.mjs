import { execFileSync } from 'node:child_process';
import { ADMIN, RUN, api, eq, ok, section, step } from '../harness.mjs';

section('import-extras', async (page) => {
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
  const prefix = `ix${RUN}`;
  const bearer = (text) => ({ authorization: `Bearer ${text}` });
  const as = (text) => (match, item, value) =>
    api.call(match, item, value, { auth: false, headers: bearer(text) });
  const login = async (email, password) =>
    (await api.call('POST', '/auth/login', { email, password }, { auth: false })).json;
  const rows = (list) => list.map((item, index) => ({ ...item, __row: index + 2 }));
  const imp = (sheets, { dry = false, mode = 'merge' } = {}) =>
    api.call('POST', `/admin/import${dry ? '?dry=1' : ''}`, {
      mode,
      sheets: Object.fromEntries(Object.entries(sheets).map(([key, value]) => [key, rows(value)])),
    });
  const errs = (response) =>
    (response.json.errors || [])
      .map((error) => `${error.sheet}${error.row ? `#${error.row}` : ''}: ${error.message}`)
      .join(' | ');
  const cat = { name: `Imp cat ${prefix}` };
  const BR = (number, extra = {}) => ({
    name: `Imp ${number} ${prefix}`,
    address: `${number} Road`,
    city: 'Lahore',
    phone: '042 111 2222',
    lat: 31.5,
    lng: 74.3,
    delivers: 'yes',
    pickup: 'yes',
    radius_km: 10,
    delivery_fee: 150,
    active: 'yes',
    ...extra,
  });
  const CA = (number, br, extra = {}) => ({
    name: `Cash ${number}`,
    email: `cash.${number}.${prefix}@example.com`,
    password: 'Passw0rd!x',
    branch: br,
    max_discount_pct: 10,
    can_refund: 'yes',
    ...extra,
  });
  const PRODUCTS = [
    {
      name: `Imp Tee ${prefix}`,
      category: cat.name,
      price: 1000,
      cost_price: 400,
      [`stock:Imp A ${prefix}`]: 10,
      [`stock:Imp B ${prefix}`]: 5,
    },
    {
      name: `Imp Mug ${prefix}`,
      category: cat.name,
      price: 500,
      cost_price: 200,
      [`stock:Imp A ${prefix}`]: 7,
      [`stock:Imp B ${prefix}`]: 0,
    },
  ];
  const VARIANTS = [
    {
      product: `Imp Tee ${prefix}`,
      size: 'M',
      color: 'Black',
      stock: 0,
      [`stock:Imp A ${prefix}`]: 6,
      [`stock:Imp B ${prefix}`]: 2,
    },
    {
      product: `Imp Tee ${prefix}`,
      size: 'L',
      color: 'Black',
      stock: 0,
      [`stock:Imp A ${prefix}`]: 4,
      [`stock:Imp B ${prefix}`]: 3,
    },
  ];
  const base = { categories: [cat], products: PRODUCTS, variants: VARIANTS };
  const people = {
    branches: [BR('A'), BR('B')],
    cashiers: [
      CA(1, `Imp A ${prefix}`),
      CA(2, `Imp A ${prefix}`),
      CA(3, `Imp B ${prefix}`),
      CA(4, `Imp B ${prefix}`),
    ],
    pharmacists: [
      {
        name: 'Pharma One',
        email: `pharma.1.${prefix}@example.com`,
        password: 'Passw0rd!x',
        license_no: 'PMDC-1',
      },
      { name: 'Pharma Two', email: `pharma.2.${prefix}@example.com`, password: 'Passw0rd!x' },
    ],
    branchstaff: [
      {
        name: 'Manager A',
        email: `mgr.a.${prefix}@example.com`,
        password: 'Passw0rd!x',
        branch: `Imp A ${prefix}`,
      },
    ],
  };
  const promos = [
    {
      name: `Imp Tee 10% ${prefix}`,
      kind: 'product',
      type: 'percent',
      value: 10,
      items: `Imp Tee ${prefix}`,
    },
    {
      name: `Imp Tee M ${prefix}`,
      kind: 'variant',
      type: 'amount',
      value: 100,
      items: `Imp Tee ${prefix} | M | Black`,
    },
    {
      name: `Imp Bundle ${prefix}`,
      kind: 'bundle',
      type: 'fixed',
      value: 1200,
      items: `Imp Tee ${prefix} | L | Black; Imp Mug ${prefix} x2`,
    },
    {
      name: `Imp Order ${prefix}`,
      kind: 'order',
      type: 'percent',
      value: 5,
      min_order: 2000,
      badge: 'Big basket',
    },
  ];
  const coupons = [
    {
      code: `WELCOME${prefix}`.toUpperCase().slice(0, 28),
      name: `Imp welcome ${prefix}`,
      type: 'percent',
      value: 15,
      usage_limit: 100,
      ends_at: '2099-01-01',
    },
    {
      code: `FLAT${prefix}`.toUpperCase().slice(0, 28),
      type: 'amount',
      value: 200,
      min_order: 1500,
    },
  ];
  const made = {};

  await step(
    page,
    'with the add-ons off, the new sheets are skipped with a warning and nothing is created',
    async () => {
      const currentImp = await imp({ ...base, ...people }, { dry: true });
      eq(
        currentImp.json.ok,
        true,
        errs(currentImp) || JSON.stringify(currentImp.json).slice(0, 300),
      );
      const ids = (currentImp.json.warnings || []).map((warning) => `${warning.sheet}`);
      for (const item of ['Branches', 'Cashiers', 'Pharmacists', 'BranchStaff'])
        ok(ids.includes(item), `${item} skipped: ${ids.join()}`);
      eq(currentImp.json.summary.branches, undefined, 'no branches in the summary');
    },
  );

  // earlier sections leave branches and cashiers behind: set the plan limits relative to what is there, so "2 branches, 4 cashiers" is what this file may add
  const setPlan = (value, item) =>
    sql(
      `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, ${value}, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, ${item}, '${now()}'); DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, 1, '${now()}');`,
    );
  setPlan(0, 0);
  const existingBranches = (await api.call('GET', '/admin/branches')).json.items.length;
  const existingCashiers = (await api.call('GET', '/admin/pos')).json.cashiers.length;
  setPlan(existingBranches + 2, existingCashiers + 4);

  await step(
    page,
    'every row is checked: branches, cashiers, pharmacists, staff, promotions and coupons name the sheet and row',
    async () => {
      const bad = async (extra, needle, why) => {
        const currentImp = await imp({ ...base, ...people, ...extra }, { dry: true });
        eq(currentImp.json.ok, false, `${why}: should fail`);
        ok(
          errs(currentImp).toLowerCase().includes(needle.toLowerCase()),
          `${why}: got ${errs(currentImp)}`,
        );
      };
      await bad({ branches: [BR('A', { lat: 95 })] }, 'Branches#2', 'bad latitude');
      await bad({ branches: [BR('A', { address: '' })] }, 'address', 'no address');
      await bad(
        { branches: [BR('A', { delivers: 'no', pickup: 'no' })] },
        'delivery, pickup',
        'offers nothing',
      );
      await bad({ branches: [BR('A', { email: 'nope' })] }, 'email', 'bad email');
      await bad({ branches: [BR('A'), BR('A')] }, 'listed twice', 'duplicate branch');
      await bad({ branches: [BR('A'), BR('B'), BR('C')] }, 'allows up to', 'branch limit');
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`, { password: '' })] },
        'password is required',
        'new cashier needs a password',
      );
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`, { password: 'short' })] },
        'at least',
        'weak password',
      );
      await bad({ cashiers: [CA(1, 'Nowhere')] }, 'no branch called', 'unknown branch');
      await bad({ cashiers: [CA(1, '')] }, 'branch is required', 'branch missing');
      await bad({ cashiers: [CA(1, `Imp A ${prefix}`, { email: 'nope' })] }, 'email', 'bad email');
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`, { max_discount_pct: 101 })] },
        'max_discount_pct',
        'discount over 100',
      );
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`, { can_refund: 'maybe' })] },
        'can_refund',
        'refund flag',
      );
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`), CA(1, `Imp B ${prefix}`)] },
        'listed twice',
        'same email twice',
      );
      await bad(
        { cashiers: [...people.cashiers, CA(5, `Imp A ${prefix}`)] },
        'allows',
        'cashier limit',
      );
      await bad(
        { cashiers: [CA(1, `Imp A ${prefix}`, { email: ADMIN.email })] },
        'another kind of account',
        'cannot take over the admin login',
      );
      await bad(
        { pharmacists: [{ name: 'P', email: `p.${prefix}@example.com` }] },
        'password is required',
        'pharmacist password',
      );
      await bad(
        {
          branchstaff: [
            {
              name: 'M',
              email: `m.${prefix}@example.com`,
              password: 'Passw0rd!x',
              branch: 'Nowhere',
            },
          ],
        },
        'no branch called',
        'staff branch',
      );
      await bad(
        { products: [{ ...PRODUCTS[0], 'stock:Missing': 3 }, PRODUCTS[1]] },
        'no branch or warehouse called',
        'stock column for an unknown branch',
      );
      {
        const under = (object) =>
          Object.fromEntries(
            Object.entries(object).map(([key, value]) => [
              key.startsWith('stock:') ? key.toLowerCase().replace(/ /g, '_') : key,
              value,
            ]),
          );
        const currentImp = await imp(
          {
            ...base,
            branches: people.branches,
            products: PRODUCTS.map(under),
            variants: VARIANTS.map(under),
          },
          { dry: true },
        );
        eq(
          currentImp.json.ok,
          true,
          `headers as the browser reads them (stock:imp_a_...): ${errs(currentImp)}`,
        );
      }
      for (const [extra, needle, why] of [
        [{ promotions: [{ ...promos[0], kind: 'nonsense' }] }, 'promotions#2', 'bad kind'],
        [{ promotions: [{ ...promos[0], type: 'fixed' }] }, 'reduced', 'fixed only for bundles'],
        [{ promotions: [{ ...promos[0], value: 0 }] }, 'percent', 'zero value'],
        [{ promotions: [{ ...promos[0], value: 101 }] }, 'percent', 'over 100 percent'],
        [
          { promotions: [{ ...promos[0], items: 'Not a product' }] },
          'was not found',
          'unknown product',
        ],
        [{ promotions: [{ ...promos[0], items: '' }] }, 'at least one product', 'no product'],
        [
          { promotions: [{ ...promos[1], items: `Imp Tee ${prefix} | XXL | Pink` }] },
          'no variant',
          'unknown variant',
        ],
        [
          { promotions: [{ ...promos[2], items: `Imp Tee ${prefix}` }] },
          'two items',
          'bundle of one',
        ],
        [
          { promotions: [{ ...promos[0], starts_at: '2030-01-02', ends_at: '2030-01-01' }] },
          'after the start',
          'end before start',
        ],
        [{ promotions: [{ ...promos[0], starts_at: 'sometime' }] }, 'valid date', 'bad date'],
        [{ promotions: [{ ...promos[0], code: 'x' }] }, 'code can use', 'bad code'],
        [{ promotions: [promos[0], promos[0]] }, 'listed twice', 'same name twice'],
        [
          {
            promotions: [
              { ...promos[0], code: 'SAMECODE' },
              { ...promos[3], code: 'SAMECODE' },
            ],
          },
          'listed twice',
          'same code twice',
        ],
        [{ coupons: [{ ...coupons[0], code: '' }] }, 'code is required', 'coupon without code'],
        [{ coupons: [{ ...coupons[0], value: 'abc' }] }, 'percent', 'coupon value'],
        [{ coupons: [{ ...coupons[0], active: 'maybe' }] }, 'active', 'coupon active flag'],
        [
          { coupons: [coupons[0], { ...coupons[1], code: coupons[0].code }] },
          'listed twice',
          'coupon code twice',
        ],
      ])
        await bad(extra, needle, why);
      eq(
        (await api.call('GET', '/admin/branches')).json.items.length,
        existingBranches,
        'nothing was created by the failed checks',
      );
    },
  );

  await step(
    page,
    'a clean file creates 2 branches with 2 cashiers each, pharmacists, staff, promotions, coupons and per-branch stock',
    async () => {
      const dry = await imp({ ...base, ...people, promotions: promos, coupons }, { dry: true });
      eq(dry.json.ok, true, errs(dry));
      eq(dry.json.summary.branches.new, 2, 'dry run says 2 branches');
      eq(dry.json.summary.cashiers.new, 4, '4 cashiers');
      eq(dry.json.summary.promotions.new, 4, '4 promotions');
      eq(dry.json.summary.coupons.new, 2, '2 coupons');
      eq(
        (await api.call('GET', '/admin/branches')).json.items.length,
        existingBranches,
        'a dry run changes nothing',
      );
      const currentImp = await imp({ ...base, ...people, promotions: promos, coupons });
      eq(
        currentImp.json.ok && currentImp.json.applied,
        true,
        errs(currentImp) || JSON.stringify(currentImp.json),
      );
      const branches = (await api.call('GET', '/admin/branches')).json.items.filter((item) =>
        item.name.includes(prefix),
      );
      eq(branches.length, 2, 'two branches');
      made.branches = branches;
      const pos = (await api.call('GET', '/admin/pos')).json;
      const mine = pos.cashiers.filter((cashier) => cashier.email.includes(prefix));
      eq(mine.length, 4, 'four cashiers');
      for (const branch of branches)
        eq(
          mine.filter((item) => item.branch_id === branch.id).length,
          2,
          `${branch.name} has two cashiers`,
        );
      eq(
        mine.every((item) => item.max_discount_pct === 10 && item.can_refund),
        true,
        'permissions saved',
      );
      made.cashiers = mine;
      const rxs = (await api.call('GET', '/admin/rx')).json.pharmacists.filter((pharmacist) =>
        pharmacist.email.includes(prefix),
      );
      eq(rxs.length, 2, 'two pharmacists');
      eq(rxs.find((rx) => rx.email.startsWith('pharma.1')).license_no, 'PMDC-1', 'licence');
      made.pharmacists = rxs;
      const st = (
        await api.call(
          'GET',
          `/admin/branches/${branches.find((branch) => branch.name.includes('Imp A')).id}/staff`,
        )
      ).json.items;
      eq(st.length, 1, 'one staff member at branch A');
      made.staff = st;
      // stock per branch
      const branchA = branches.find((branch) => branch.name.includes('Imp A '));
      const branchB = branches.find((branch) => branch.name.includes('Imp B '));
      const stock = async (value) =>
        Object.fromEntries(
          (
            await api.call(
              'GET',
              `/admin/branches/${value.id}/stock?q=${encodeURIComponent('Imp ')}&limit=100`,
            )
          ).json.items
            .filter((item) => item.product_name?.includes(prefix) || item.name?.includes(prefix))
            .map((item) => [
              `${item.product_name || item.name}|${item.size}|${item.color}`,
              item.stock,
            ]),
        );
      const sa = await stock(branchA);
      const sb = await stock(branchB);
      eq(
        Object.values(sa).reduce((total, item) => total + item, 0),
        7 + 6 + 4,
        'branch A stock = Mug 7 + Tee M 6 + Tee L 4',
      );
      eq(
        Object.values(sb).reduce((total, item) => total + item, 0),
        0 + 2 + 3,
        'branch B stock',
      );
      const tee = (
        await api.call(
          'GET',
          `/products/${(await api.call('GET', `/admin/products?q=${encodeURIComponent(`Imp Tee ${prefix}`)}`)).json.items[0].slug}`,
          null,
          { auth: false },
        )
      ).json.product;
      eq(
        tee.variants.reduce((total, variant) => total + variant.stock, 0),
        6 + 2 + 4 + 3,
        'the shop sees the sum of both branches',
      );
      // promotions and coupons exist and work
      const ds = (await api.call('GET', '/admin/discounts')).json.items.filter(
        (item) => item.name.includes(prefix) || (item.code || '').includes(prefix.toUpperCase()),
      );
      made.discounts = ds;
      eq(ds.filter((item) => item.kind === 'product').length, 1, 'product promotion');
      eq(ds.find((item) => item.kind === 'bundle').items.length, 2, 'bundle has two lines');
      eq(
        ds.find((item) => item.kind === 'bundle').items.find((item) => item.qty === 2) != null,
        true,
        'x2 quantity kept',
      );
      eq(
        ds.find((item) => item.kind === 'variant').items[0].variant_id != null,
        true,
        'variant promotion points at the exact variant',
      );
      eq(ds.find((item) => item.name === promos[3].name).min_order, 2000, 'minimum order');
      eq(ds.find((item) => item.name === promos[3].name).badge, 'Big basket', 'badge');
      const c1 = ds.find((item) => item.code === coupons[0].code);
      eq(c1.type, 'percent', 'coupon type');
      eq(c1.usage_limit, 100, 'usage limit');
      ok(c1.ends_at.startsWith('2099'), 'end date');
      eq(
        ds.find((item) => item.code === coupons[1].code).name.startsWith('Coupon '),
        true,
        'default coupon name',
      );
    },
  );

  await step(
    page,
    'the people can really sign in, and each only reaches their own area',
    async () => {
      const currentLogin = await login(people.cashiers[0].email, 'Passw0rd!x');
      ok(currentLogin.token, 'cashier signs in');
      eq((await as(currentLogin.token)('GET', '/pos/me')).status, 200, 'the till opens');
      eq(
        (await as(currentLogin.token)('GET', '/admin/orders')).status,
        403,
        'a cashier is not an admin',
      );
      const item = await login(people.pharmacists[0].email, 'Passw0rd!x');
      ok(item.token, 'pharmacist signs in');
      eq((await as(item.token)('GET', '/pharmacist/queue')).status, 200, 'the review queue opens');
      eq((await as(item.token)('GET', '/pos/me')).status >= 400, true, 'a pharmacist has no till');
      const match = await login(people.branchstaff[0].email, 'Passw0rd!x');
      ok(match.token, 'branch staff sign in');
      eq((await as(match.token)('GET', '/admin/orders')).status, 403, 'staff are not admins');
    },
  );

  await step(
    page,
    'importing again updates by name, email and code; a blank password keeps the old one; nothing is duplicated',
    async () => {
      const again = {
        ...base,
        ...people,
        cashiers: people.cashiers.map((cashier, index) => ({
          ...cashier,
          password: '',
          max_discount_pct: index === 0 ? 25 : 10,
          branch: index === 1 ? `Imp B ${prefix}` : cashier.branch,
        })),
        promotions: promos.map((promo) => ({
          ...promo,
          value: promo.kind === 'percent' ? promo.value : promo.value,
        })),
        coupons: [{ ...coupons[0], value: 20 }, coupons[1]],
      };
      const currentImp = await imp(again);
      eq(
        currentImp.json.ok && currentImp.json.applied,
        true,
        errs(currentImp) || JSON.stringify(currentImp.json).slice(0, 300),
      );
      eq(currentImp.json.summary.branches.new, 0, 'no new branches');
      eq(currentImp.json.summary.branches.updated, 2, 'both updated');
      eq(currentImp.json.summary.cashiers.new, 0, 'no new cashiers');
      eq(currentImp.json.summary.promotions.new, 0, 'no new promotions');
      eq(currentImp.json.summary.coupons.updated, 2, 'coupons updated by code');
      const pos = (await api.call('GET', '/admin/pos')).json;
      const mine = pos.cashiers.filter((cashier) => cashier.email.includes(prefix));
      eq(mine.length, 4, 'still four cashiers');
      eq(
        mine.find((item) => item.email === people.cashiers[0].email).max_discount_pct,
        25,
        'permission updated',
      );
      eq(
        mine.find((item) => item.email === people.cashiers[1].email).branch_name,
        `Imp B ${prefix}`,
        'moved to the other branch',
      );
      ok((await login(people.cashiers[0].email, 'Passw0rd!x')).token, 'old password still works');
      const matches = (await api.call('GET', '/admin/branches')).json.items.filter((item) =>
        item.name.includes(prefix),
      );
      eq(matches.length, 2, 'still two branches');
      const ds = (await api.call('GET', '/admin/discounts')).json.items.filter(
        (item) => item.name.includes(prefix) || (item.code || '').includes(prefix.toUpperCase()),
      );
      eq(ds.length, 6, 'still six promotions / coupons');
      eq(ds.find((item) => item.code === coupons[0].code).value, 20, 'coupon value updated');
      const changed = await imp({
        ...base,
        cashiers: [{ ...people.cashiers[2], password: 'NewPassw0rd!y' }],
      });
      eq(changed.json.ok, true, errs(changed));
      ok(
        (await login(people.cashiers[2].email, 'NewPassw0rd!y')).token,
        'a new password replaces the old',
      );
      eq(
        (await login(people.cashiers[2].email, 'Passw0rd!x')).token ?? null,
        null,
        'the old password stops working',
      );
      const dup = await imp({ ...base, branches: [BR('A'), BR('B'), BR('C')] }, { dry: true });
      eq(dup.json.ok, false, 'a third branch is over the limit');
      ok(errs(dup).includes('allows up to'), errs(dup));
    },
  );

  await step(page, 'the shop applies an imported coupon at checkout', async () => {
    const tee = (
      await api.call('GET', `/admin/products?q=${encodeURIComponent(`Imp Mug ${prefix}`)}`)
    ).json.items[0];
    const full = (await api.call('GET', `/products/${tee.slug}`, null, { auth: false })).json
      .product;
    const quote = (qty, code) =>
      api.call(
        'POST',
        '/cart/quote',
        { items: [{ variantId: full.variants[0].id, qty }], code },
        { auth: false },
      );
    let currentQuote = await quote(3, coupons[1].code.toLowerCase());
    eq(currentQuote.status, 200, JSON.stringify(currentQuote.json));
    eq(currentQuote.json.discount, 200, 'RS 200 off a basket of 1,500');
    eq(currentQuote.json.code.ok, true, 'the code is accepted');
    currentQuote = await quote(2, coupons[1].code);
    eq(currentQuote.json.discount, 0, 'below the minimum order the coupon gives nothing');
    currentQuote = await quote(3, coupons[0].code);
    eq(
      currentQuote.json.discount,
      300,
      'the 20% coupon (updated by the second import) takes 300 off 1,500',
    );
  });

  await step(
    page,
    'replace mode with a Promotions sheet clears the old promotions; cleanup',
    async () => {
      const currentImp = await imp({ ...base, promotions: [promos[3]] }, { mode: 'replace' });
      eq(
        currentImp.json.ok && currentImp.json.applied,
        true,
        errs(currentImp) || JSON.stringify(currentImp.json).slice(0, 300),
      );
      const ds = (await api.call('GET', '/admin/discounts')).json.items;
      eq(
        ds.filter(
          (item) => item.name.includes(prefix) || (item.code || '').includes(prefix.toUpperCase()),
        ).length,
        1,
        "only the sheet's promotion is left (and no coupons)",
      );
      for (const item of ds.filter((entry) => entry.name.includes(prefix)))
        await api.call('DELETE', `/admin/discounts/${item.id}`);
      for (const cashier of made.cashiers)
        await api.call('DELETE', `/admin/pos/cashiers/${cashier.id}`);
      for (const pharmacist of made.pharmacists)
        await api.call('DELETE', `/admin/rx/pharmacists/${pharmacist.id}`);
      for (const item of made.staff)
        await api.call('DELETE', `/admin/branches/${made.branches[0].id}/staff/${item.id}`);
      for (const branch of made.branches)
        eq(
          (await api.call('DELETE', `/admin/branches/${branch.id}`)).status,
          200,
          'branch removed',
        );
      for (const item of (
        await api.call('GET', `/admin/products?q=${encodeURIComponent(`Imp `)}&limit=50`)
      ).json.items.filter((entry) => entry.name.includes(prefix)))
        await api.call('DELETE', `/admin/products/${item.id}`);
    },
  );

  sql('DELETE FROM store_pos; DELETE FROM store_fulfilment; DELETE FROM store_rx;');
});
