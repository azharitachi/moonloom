import { execFileSync } from 'node:child_process';
import { ADMIN, BASE, api, eq, ok, section, step } from '../harness.mjs';
import { generate } from '../../../scripts/gen/engine.mjs';
import { makePlan } from '../../../scripts/gen/plan.mjs';

// The Console's test-data generator, run against this test store with every add-on on: it makes data for each feature within the
// store's limits and hands back working logins.
section('generator', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log('  (skipped: run through node tests/e2e/run.mjs)');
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
  const countProducts = async () => {
    let count = 0;
    for (let counter = 1; counter < 40; counter++) {
      const { items } = (await api.call('GET', `/admin/products?limit=50&page=${counter}`)).json;
      count += items.length;
      if (items.length < 50) break;
    }
    return count;
  };
  let out;
  let before;
  const messages = [];

  await step(page, 'the store has every add-on on and room for only 5 more products', async () => {
    before = await countProducts();
    sql(
      `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 20, '${now()}');
       DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 20, '${now()}');
       DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 1, 20, '${now()}');
       DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, 1, '${now()}');
       DELETE FROM store_limits; INSERT INTO store_limits (id, max_products, max_categories, max_promotions, updated_at) VALUES (1, ${before + 5}, 0, 0, '${now()}');`,
    );
    const text = (await api.call('GET', '/settings?parts=all')).json;
    ok(text.branches && text.pos && text.warehouses && text.rx, 'all four add-ons are on');
  });

  await step(page, 'the plan respects the limit and includes every feature', async () => {
    const store = {
      limits: { maxProducts: before + 5, maxCategories: 0, maxPromotions: 0 },
      usage: { products: before, categories: 0, promotions: 0 },
      branches: { enabled: true, max: 20 },
      pos: { enabled: true, max: 20 },
      warehouses: { enabled: true, max: 20 },
      rx: { enabled: true },
    };
    const plan = makePlan(store, {
      products: 24,
      variantsMin: 4,
      variantsMax: 4,
      orders: 10,
      shoppers: 4,
      sales: 8,
    });
    eq(plan.counts.products, 5, 'capped to the room left');
    eq(`${plan.counts.variantsMin}-${plan.counts.variantsMax}`, '4-4', 'four variants each');
    ok(
      plan.steps.every((currentStep) => currentStep.run),
      'every step runs',
    );
    out = await generate({
      base: BASE,
      admin: ADMIN,
      plan,
      log: (line) => messages.push(line),
      emit: (id, status, note) => messages.push(`${id}:${status}:${note}`),
    });
  });

  await step(page, 'every step finished, none failed', async () => {
    const bad = out.steps.filter((currentStep) => currentStep.status === 'failed');
    eq(bad.length, 0, `failed steps: ${JSON.stringify(bad)}`);
    const skipped = out.steps.filter((currentStep) => currentStep.status === 'skipped');
    eq(skipped.length, 0, `skipped steps: ${JSON.stringify(skipped)}`);
    ok(
      messages.some((message) => message.startsWith('till:running')),
      'progress was reported live',
    );
  });

  await step(page, 'nothing went over the limit', async () => {
    eq((await countProducts()) - before, 5, 'five products made, no more');
    ok(
      out.warnings.some((warning) => /limit/i.test(warning)) === false || out.made.products === 5,
      'limit was handled',
    );
  });

  await step(page, 'each feature left data behind', async () => {
    const { made } = out;
    for (const item of [
      'categories',
      'products',
      'promotions',
      'shoppers',
      'branches',
      'managers',
      'warehouses',
      'orders',
      'cashiers',
      'till sales',
      'pharmacists',
      'prescriptions',
      'product views',
    ])
      ok(made[item] > 0, `${item} made (${JSON.stringify(made)})`);
    // browsing left a "people who viewed this also viewed" row behind
    const list = (await api.call('GET', '/admin/products?limit=50&page=1')).json.items.filter(
      (item) => item.name.includes(`(${out.tag})`) && !item.rx_required && item.is_active !== false,
    );
    let shown = 0;
    for (const item of list) {
      const value = (await api.call('GET', `/products/${item.slug}/also-viewed`)).json;
      if (value?.viewed && value.items.length) shown++;
    }
    ok(shown > 0, `${shown} of ${list.length} products have "also viewed" suggestions`);
  });

  await step(
    page,
    'the products fit the kind of shop: a store with prescriptions gets medicines',
    async () => {
      eq(out.plan.profile.id, 'pharmacy', 'matched to a pharmacy');
      const names = [];
      for (let counter = 1; counter < 10; counter++) {
        const { items } = (await api.call('GET', `/admin/products?limit=50&page=${counter}`)).json;
        names.push(...items.filter((item) => item.name.includes(`(${out.tag})`)));
        if (items.length < 50) break;
      }
      eq(names.length, 5, 'the five products made in this run');
      ok(
        names.every((name) =>
          /mg|Tablet|Syrup|Capsule|Spray|Gel|Insulin|Vitamin|Thermometer|Monitor|Mask|Sanitizer|Kit|Glucometer|Lozenge|Omega|Calcium|Multivitamin/i.test(
            name.name,
          ),
        ),
        `medical names: ${names.map((name) => name.name)}`,
      );
      ok(
        names.some((name) => name.rx_required),
        'at least one needs a prescription',
      );
      for (const name of names) {
        const full = (await api.call('GET', `/admin/products/${name.id}`)).json.product;
        eq(full.variants.length, 4, `${name.name} has four variants`);
      }
    },
  );

  await step(page, 'every login in the result signs in', async () => {
    const roles = new Set(out.logins.map((login) => login.role));
    for (const item of [
      'Admin',
      'Shopper',
      'Branch manager',
      'Cashier',
      'Warehouse staff',
      'Pharmacist',
    ])
      ok(roles.has(item), `a ${item} login is listed`);
    for (const login of out.logins) {
      const response = await api.call(
        'POST',
        '/auth/login',
        { email: login.email, password: login.password },
        { auth: false },
      );
      eq(response.status, 200, `${login.role} ${login.email} signs in`);
    }
  });

  await step(
    page,
    'a store whose branch, cashier and warehouse limits are used up still gets orders and till sales',
    async () => {
      const nb = (await api.call('GET', '/admin/branches')).json.items.length;
      const nc = (await api.call('GET', '/admin/pos')).json.cashiers.length;
      const nw = (await api.call('GET', '/admin/warehouses')).json.items.length;
      sql(
        `UPDATE store_fulfilment SET max_branches = ${nb}; UPDATE store_pos SET max_cashiers = ${nc}; UPDATE store_warehouse SET max_warehouses = ${nw};`,
      );
      const full = {
        limits: { maxProducts: before + 5, maxCategories: 0, maxPromotions: 0 },
        usage: { products: before + 5, categories: 0, promotions: 0 },
        branches: { enabled: true, max: nb },
        pos: { enabled: true, max: nc },
        warehouses: { enabled: true, max: nw },
        rx: { enabled: true },
      };
      const currentGenerate = await generate({
        base: BASE,
        admin: ADMIN,
        plan: makePlan(full, { orders: 30, shoppers: 3, sales: 20 }),
      });
      ok(
        currentGenerate.ok,
        JSON.stringify(
          currentGenerate.steps.filter((currentStep) => currentStep.status !== 'done'),
        ),
      );
      ok(currentGenerate.made.orders >= 30, `30 orders made, got ${currentGenerate.made.orders}`);
      ok(
        currentGenerate.made['till sales'] >= 18,
        `about 20 till sales made, got ${currentGenerate.made['till sales']}: ${currentGenerate.warnings.slice(-4)}`,
      );
      ok(
        currentGenerate.logins.some((login) => login.role === 'Cashier'),
        'a cashier login is shown',
      );
      ok(currentGenerate.made.deliveries >= 1, 'the warehouse got a delivery');
    },
  );

  await step(
    page,
    'a clothing store gets clothes, with its own filter and promotions',
    async () => {
      sql(
        'DELETE FROM store_limits; DELETE FROM store_pos; DELETE FROM store_fulfilment; DELETE FROM store_warehouse; DELETE FROM store_rx;',
      );
      const plan = makePlan(
        {
          preset: 'fashion',
          limits: {},
          usage: {},
          branches: { enabled: false },
          pos: { enabled: false },
          warehouses: { enabled: false },
          rx: { enabled: false },
        },
        { products: 8, variantsMin: 2, variantsMax: 2, orders: 50, shoppers: 3 },
      );
      eq(plan.profile.id, 'fashion', 'matched to fashion');
      const currentGenerate = await generate({ base: BASE, admin: ADMIN, plan });
      ok(currentGenerate.ok, JSON.stringify(currentGenerate.steps));
      const all = (await api.call('GET', '/admin/products?limit=50&page=1')).json.items.filter(
        (item) => item.name.includes(`(${currentGenerate.tag})`),
      );
      eq(all.length, 8, 'eight products');
      for (const item of all.slice(0, 3)) {
        const full = (await api.call('GET', `/admin/products/${item.id}`)).json.product;
        eq(full.variants.length, 2, 'two variants each');
        ok(full.images?.length >= 1, `${full.name} has a picture`);
      }
      ok(
        currentGenerate.made.orders >= 50,
        `all 50 orders were made, got ${currentGenerate.made.orders}`,
      );
      ok(
        all.every((item) =>
          /Pajama|Hoodie|Robe|Tee|Pants|Shorts|Sweatshirt|Mask|Scrunchie|Slippers|Socks|Night|Sleep|Kimono|Jogger/i.test(
            item.name,
          ),
        ),
        `clothing names: ${all.map((item) => item.name)}`,
      );
      ok(!all.some((item) => item.rx_required), 'no prescriptions');
      const { items } = (await api.call('GET', '/admin/filters')).json;
      ok(
        items.some((item) => item.label === `Fabric (gen ${currentGenerate.tag})`),
        'a Fabric filter',
      );
      const stringify = JSON.stringify((await api.call('GET', '/admin/discounts')).json);
      ok(
        /Sleep-in sale|Pajama bundle|Loungewear week/.test(stringify),
        'promotions named for the shop',
      );
    },
  );

  await step(page, 'a second run makes more, with a different tag', async () => {
    const again = await generate({
      base: BASE,
      admin: ADMIN,
      plan: makePlan(
        {
          limits: {},
          usage: {},
          branches: { enabled: false },
          pos: { enabled: false },
          warehouses: { enabled: false },
          rx: { enabled: false },
        },
        { products: 2, variantsMin: 1, variantsMax: 1, orders: 2, shoppers: 2 },
      ),
    });
    ok(again.tag !== out.tag, 'new tag');
    ok(again.ok && again.made.shoppers > 0, 'shoppers made');
    ok(
      !again.logins.some((login) =>
        out.logins.some(
          (currentLogin) => currentLogin.role === 'Shopper' && currentLogin.email === login.email,
        ),
      ),
      'emails differ',
    );
  });

  sql(
    'DELETE FROM store_pos; DELETE FROM store_fulfilment; DELETE FROM store_warehouse; DELETE FROM store_rx; DELETE FROM store_limits;',
  ); // the other sections run as a plain online store
});
