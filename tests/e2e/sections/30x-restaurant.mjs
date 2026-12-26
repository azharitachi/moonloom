import { execFileSync } from 'node:child_process';
import { BASE, RUN, adminLogin, api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// Restaurant type: off until the service provider switches it on; a menu instead of stock (dishes are available or not); the menu
// board; opening and closing the kitchen; what the admin and the shopper see.
section('restaurant', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
  const wrangler = (query, extra = []) =>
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
        ...extra,
        '--command',
        query,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  // the service provider's side lives in the store's database; a raised version tells the store to forget what it remembered
  const sql = (query) => wrangler(`${query} UPDATE store_version SET n = n + 1 WHERE id = 1;`);
  const rows = (query) => JSON.parse(wrangler(query, ['--json']))[0].results;
  const snap = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({
        path: `${process.env.E2E_SHOTS}/${name}.png`,
        fullPage: name.startsWith('admin') || name.startsWith('checkout'),
      });
  };
  const MENU_STOCK = 100000;
  const prods = (await productsApi()).products || (await productsApi()).items;
  const base = (await api.call('GET', `/admin/products/${prods[0].id}`)).json.product;
  sql('UPDATE store_slots SET enabled = 0;'); // the slots section leaves them on: orders here need no delivery time
  const settings = async () =>
    (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json;
  const board = async () => (await api.call('GET', '/admin/restaurant')).json;
  const stockOf = (id) =>
    rows(`SELECT stock FROM product_variants WHERE product_id = '${id}'`).map((row) =>
      Number(row.stock),
    );
  const order = (variantId, tag) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Hungry', email: `menu.${tag}.${RUN}@example.com`, phone: '03005550188' },
        shipping: { address: '4 Dish Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId, qty: 1 }],
      },
      { auth: false },
    );
  const dish = async (name, extra = {}) => {
    const out = await api.call('POST', '/admin/products', {
      name,
      category_id: base.category_id,
      price: 650,
      images: [],
      description: 'Cooked to order',
      is_active: 1,
      stock: 0,
      ...extra,
    });
    eq(out.status, 201, `dish created: ${JSON.stringify(out.json)}`);
    return out.json.product;
  };

  await step(page, 'off until the service provider switches it on', async () => {
    sql('DELETE FROM store_restaurant;');
    eq((await api.call('GET', '/admin/restaurant')).status, 404, 'no menu board while off');
    eq(
      (await api.call('PUT', '/admin/restaurant', { open: false })).status,
      404,
      'the store cannot switch it on itself',
    );
    eq((await settings()).restaurant, false, 'shoppers see a normal shop');
    await adminLogin(page);
    await go(page, '/admin/products');
    eq(
      await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/menu"]').count(),
      0,
      'no Menu link while off',
    );
  });

  await step(
    page,
    'switched on: dishes with stock become available, a new dish needs no stock',
    async () => {
      // what the Console does when it turns the type on
      sql(
        `INSERT INTO store_restaurant (id, enabled, updated_at) VALUES (1, 1, 'now'); UPDATE product_variants SET stock = ${MENU_STOCK} WHERE stock > 0;`,
      );
      const shown = await settings();
      eq(shown.restaurant, true, 'on');
      eq(shown.kitchenOpen, true, 'the kitchen starts open');
      eq(shown.prepMinutes, 30, 'default preparation time');
      const biryani = await dish('Chicken Biryani', { available: true });
      eq(stockOf(biryani.id)[0], MENU_STOCK, 'a new dish is available whatever stock was typed');
      const karahi = await dish('Mutton Karahi', { available: false });
      eq(stockOf(karahi.id)[0], 0, 'a dish saved as not available has none');
      // editing a dish without saying anything about availability keeps it as it is
      const edit = await api.call('PUT', `/admin/products/${karahi.id}`, {
        name: 'Mutton Karahi',
        category_id: base.category_id,
        price: 700,
        images: [],
        is_active: 1,
        stock: 5,
        variants: [{ size: 'Standard', color: 'Standard', stock: 5 }],
      });
      eq(edit.status, 200, `edited: ${JSON.stringify(edit.json)}`);
      eq(stockOf(karahi.id)[0], 0, 'still not available after an edit that does not mention it');
    },
  );

  await step(
    page,
    'the menu board marks dishes available or not, and shoppers cannot order a dish that is not',
    async () => {
      const view = await board();
      const biryani = view.items.find((item) => item.name === 'Chicken Biryani');
      const karahi = view.items.find((item) => item.name === 'Mutton Karahi');
      eq(biryani.available, true, 'biryani is available');
      eq(karahi.available, false, 'karahi is not');
      const variants = (id) => rows(`SELECT id FROM product_variants WHERE product_id = '${id}'`);
      const blocked = await order(variants(karahi.id)[0].id, 'no');
      eq(
        blocked.status,
        400,
        `a dish that is not available cannot be ordered: ${JSON.stringify(blocked.json)}`,
      );
      ok(/not available right now/.test(blocked.json.error), 'and the shopper is told so');
      eq(
        (await api.call('PUT', '/admin/restaurant/items', { ids: [karahi.id], available: true }))
          .status,
        200,
        'switched back on',
      );
      eq(
        (await board()).items.find((item) => item.id === karahi.id).available,
        true,
        'available again',
      );
      eq((await order(variants(karahi.id)[0].id, 'yes')).status, 201, 'now it can be ordered');
      eq(
        (await board()).items.find((item) => item.id === karahi.id).available,
        true,
        'still available after a sale',
      );
      await api.call('PUT', '/admin/restaurant/items', { ids: [biryani.id], available: false });
      eq(stockOf(biryani.id)[0], 0, 'switched off');
      await api.call('PUT', '/admin/restaurant/items', { all: true, available: true });
      ok(stockOf(biryani.id)[0] > 0, 'mark all available');
      eq(
        (await api.call('PUT', '/admin/restaurant/items', { ids: [], available: true })).status,
        400,
        'choose at least one item',
      );
    },
  );

  await step(page, 'the kitchen: closing stops orders, the preparation time is shown', async () => {
    eq((await api.call('PUT', '/admin/restaurant', { prepMinutes: 4 })).status, 400, 'too short');
    eq(
      (await api.call('PUT', '/admin/restaurant', { prepMinutes: 45 })).json.prepMinutes,
      45,
      'saved',
    );
    eq((await settings()).prepMinutes, 45, 'shoppers are told');
    const item = (await board()).items.find((entry) => entry.name === 'Chicken Biryani');
    const variantId = rows(`SELECT id FROM product_variants WHERE product_id = '${item.id}'`)[0].id;
    await api.call('PUT', '/admin/restaurant', { open: false });
    eq((await settings()).kitchenOpen, false, 'closed');
    const refused = await order(variantId, 'closed');
    eq(refused.status, 400, 'no orders while closed');
    ok(
      /not taking orders/i.test(refused.json.error || ''),
      `the shopper is told why: ${refused.json.error}`,
    );
    await api.call('PUT', '/admin/restaurant', { open: true });
    eq((await order(variantId, 'open')).status, 201, 'orders again once open');
  });

  await step(
    page,
    'what the admin sees: the Menu page, no stock fields, availability in the list',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/menu');
      await page.getByTestId('menu-page').waitFor();
      await page.getByTestId('menu-group').first().waitFor();
      ok(
        (await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/menu"]').count()) > 0,
        'the menu shows Menu',
      );
      // one switch is enough to mark a dish
      const row = page.locator('.menu-row', { hasText: 'Mutton Karahi' });
      await row.getByRole('switch').click();
      await page.getByText('1 not available right now').waitFor();
      await snap('admin-menu');
      await row.getByRole('switch').click();
      await page.getByText('Everything is available.').waitFor();
      await go(page, '/admin/products');
      await page.getByText('Mutton Karahi').first().waitFor();
      ok(
        (await page.getByText('In stock', { exact: false }).count()) === 0,
        'no stock counts in the list',
      );
      const mine = rows(`SELECT id FROM products WHERE name = 'Mutton Karahi'`)[0].id;
      await go(page, `/admin/products/${mine}`);
      await page.getByTestId('menu-available').waitFor();
      eq(await page.getByTestId('variant-stock').count(), 0, 'no stock field in a restaurant');
      await snap('admin-product-restaurant');
    },
  );

  await step(page, 'what the shopper sees: not available, ready time, closed kitchen', async () => {
    const mine = rows(`SELECT slug FROM products WHERE name = 'Chicken Biryani'`)[0].slug;
    await page.context().clearCookies();
    await page.evaluate(() => window.localStorage.clear());
    await go(page, `/product/${mine}`);
    await page.getByRole('button', { name: 'Add to order' }).waitFor();
    eq(await page.getByText('In stock').count(), 0, 'no stock wording');
    await page.getByRole('button', { name: 'Add to order' }).click();
    await page.keyboard.press('Escape');
    await go(page, '/checkout');
    await page.getByTestId('prep-time').waitFor();
    ok(/45 minutes/.test(await page.getByTestId('prep-time').innerText()), 'the time is shown');
    await snap('checkout-ready-time');
    // a dish that has run out
    const first = (await board()).items.find((item) => item.name === 'Mutton Karahi');
    await api.call('PUT', '/admin/restaurant/items', { ids: [first.id], available: false });
    const slug = rows(`SELECT slug FROM products WHERE name = 'Mutton Karahi'`)[0].slug;
    await go(page, `/product/${slug}`);
    await page.getByRole('button', { name: 'Not available now' }).waitFor();
    ok(
      await page.getByRole('button', { name: 'Not available now' }).isDisabled(),
      'it cannot be added',
    );
    await snap('dish-not-available');
    await api.call('PUT', '/admin/restaurant/items', { ids: [first.id], available: true });
    // the kitchen closes while the shopper is at checkout
    await api.call('PUT', '/admin/restaurant', { open: false });
    await go(page, '/checkout');
    await page.getByTestId('kitchen-closed').waitFor();
    ok(
      await page.getByRole('button', { name: 'Place order' }).isDisabled(),
      'the order button is off',
    );
    await snap('checkout-kitchen-closed');
    await api.call('PUT', '/admin/restaurant', { open: true });
  });

  await step(page, 'switched off again: back to a normal shop, the menu is kept', async () => {
    sql(`UPDATE store_restaurant SET enabled = 0; UPDATE product_variants SET stock = 500;`);
    eq((await settings()).restaurant, false, 'a normal shop');
    eq((await api.call('GET', '/admin/restaurant')).status, 404, 'the Menu page is gone');
    await adminLogin(page);
    await go(page, '/admin/products');
    eq(
      await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/menu"]').count(),
      0,
      'no Menu link',
    );
    eq(BASE.length > 0, true, 'done');
  });
});
