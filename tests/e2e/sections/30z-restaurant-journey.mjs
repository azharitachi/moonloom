import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  BASE,
  RUN,
  adminLogin,
  api,
  eq,
  fill,
  go,
  productsApi,
  section,
  step,
} from '../harness.mjs';

// Not a check of new rules: walks a restaurant store from the owner's setup to a shopper's order and saves a picture of every
// screen (E2E_SHOTS=dir, files journey-NN-*.png). Run alone: node tests/e2e/run.mjs --only=import,restaurant-journey
section('restaurant-journey', async (page) => {
  const STATE = process.env.E2E_STATE;
  const DIR = process.env.E2E_SHOTS;
  if (!STATE || !DIR) {
    console.log('  (skipped: needs node tests/e2e/run.mjs and E2E_SHOTS)');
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
        `${query} UPDATE store_version SET n = n + 1 WHERE id = 1;`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  const rows = (query) =>
    JSON.parse(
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
          '--json',
          '--command',
          query,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      ),
    )[0].results;
  const DESKTOP = { width: 1280, height: 860 };
  const PHONE = { width: 400, height: 840 };
  let shot = 0;
  const snap = async (name, full = false) => {
    shot += 1;
    await page.waitForTimeout(700);
    await page.screenshot({
      path: `${DIR}/journey-${String(shot).padStart(2, '0')}-${name}.png`,
      fullPage: full,
    });
  };
  // The dish photos used for the screenshots live outside the project; without them a plain small picture stands in.
  const PLAIN_PHOTO = Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  );
  const photo = (file) => {
    try {
      return readFileSync(`/tmp/dish/${file}`);
    } catch {
      return PLAIN_PHOTO;
    }
  };
  const upload = async (file) => {
    const form = new FormData();
    form.append('file', new Blob([photo(file)], { type: 'image/jpeg' }), file);
    const response = await fetch(`${BASE}/api/admin/uploads`, {
      method: 'POST',
      headers: {
        origin: BASE,
        'x-app-token': await api.appToken(),
        authorization: `Bearer ${api.token}`,
      },
      body: form,
    });
    return (await response.json()).url;
  };
  const DISHES = [
    ['Chicken Biryani', 650, 'Mains', 'biryani.jpg', 'Basmati rice, spiced chicken, raita'],
    ['Mutton Karahi', 1450, 'Mains', 'karahi.jpg', 'Slow cooked with tomato and green chilli'],
    ['Seekh Kebab (6 pcs)', 780, 'BBQ', 'kebab.jpg', 'Charcoal grilled, with mint chutney'],
    ['Daal Chawal', 420, 'Mains', 'daal.jpg', 'Yellow lentils over steamed rice'],
    ['Mango Lassi', 260, 'Drinks', 'lassi.jpg', 'Chilled, made with fresh mangoes'],
  ];

  await step(
    page,
    'set up: the Console switches the type on and the Restaurant look is applied',
    async () => {
      sql(
        `DELETE FROM store_restaurant; INSERT INTO store_restaurant (id, enabled, updated_at) VALUES (1, 1, 'now'); UPDATE product_variants SET stock = 100000 WHERE stock > 0;`,
      );
      const { json } = await api.call('GET', '/admin/appearance');
      const look = json.presets.find((preset) => preset.id === 'restaurant');
      const saved = await api.call('PUT', '/admin/appearance', {
        ...look.config,
        options: { ...look.config.options, extra: [] },
      });
      eq(saved.status, 200, `look saved: ${JSON.stringify(saved.json).slice(0, 200)}`);
      // hide the test catalogue so the menu reads like a real one
      // clear the sample catalogue so the menu reads like a real restaurant's
      const oldItems = (await api.call('GET', '/admin/products?limit=100')).json;
      for (const item of oldItems.products || oldItems.items || [])
        await api.call('DELETE', `/admin/products/${item.id}`);
      sql(`UPDATE products SET is_active = 0; UPDATE categories SET is_active = 0;`);
      const made = {};
      for (const [label, file] of [
        ['Mains', 'biryani.jpg'],
        ['BBQ', 'kebab.jpg'],
        ['Drinks', 'lassi.jpg'],
      ]) {
        const out = await api.call('POST', '/admin/categories', {
          name: label,
          image_url: await upload(file),
          is_active: 1,
          sort_order: 0,
        });
        eq(out.status, 201, `${label}: ${JSON.stringify(out.json).slice(0, 200)}`);
        made[label] = out.json.category.id;
      }
      for (const [name, price, group, file, description] of DISHES) {
        const out = await api.call('POST', '/admin/products', {
          name,
          category_id: made[group],
          price,
          description,
          images: [await upload(file)],
          is_active: 1,
          stock: 0,
          available: name !== 'Daal Chawal',
        });
        eq(out.status, 201, `${name}: ${JSON.stringify(out.json).slice(0, 200)}`);
      }
      await api.call('PUT', '/admin/restaurant', { open: true, prepMinutes: 35 });
    },
  );

  await step(page, 'store admin: the menu board and the kitchen', async () => {
    await page.setViewportSize(DESKTOP);
    await adminLogin(page);
    await go(page, '/admin/menu');
    await page.getByTestId('menu-page').waitFor();
    await snap('admin-menu-board', true);
    await go(page, '/admin/products');
    await page.getByText('Chicken Biryani').first().waitFor();
    await snap('admin-products-list', true);
    const id = rows(`SELECT id FROM products WHERE name = 'Chicken Biryani'`)[0].id;
    await go(page, `/admin/products/${id}`);
    await page.getByTestId('menu-available').waitFor();
    await snap('admin-dish-form', true);
  });

  await step(page, 'shopper on a phone: browse, open a dish, add, check out', async () => {
    await page.context().clearCookies();
    await page.evaluate(() => window.localStorage.clear());
    await page.setViewportSize(PHONE);
    await go(page, '/');
    await page.waitForTimeout(800);
    await snap('shop-home');
    await go(page, '/shop');
    await page.getByText('Mutton Karahi').first().waitFor();
    await snap('shop-menu-list');
    const slug = rows(`SELECT slug FROM products WHERE name = 'Daal Chawal'`)[0].slug;
    await go(page, `/product/${slug}`);
    await page.getByRole('button', { name: 'Not available now' }).waitFor();
    await snap('dish-not-available');
    const biryani = rows(`SELECT slug FROM products WHERE name = 'Chicken Biryani'`)[0].slug;
    await go(page, `/product/${biryani}`);
    await page.getByRole('button', { name: 'Add to order' }).waitFor();
    await snap('dish-page');
    await page.getByRole('button', { name: 'Add to order' }).click();
    await page.waitForTimeout(900);
    await snap('cart');
    await page.keyboard.press('Escape');
    await go(page, '/checkout');
    await page.getByTestId('prep-time').waitFor();
    await snap('checkout-ready-time', true);
    await fill(page, 'Full name', 'Ayesha Khan');
    await fill(page, 'Phone / WhatsApp', '03001234567');
    await fill(page, 'Email', `journey.${RUN}@example.com`);
    await fill(page, 'Street address', '12 Garden Road');
    await fill(page, 'City', 'Lahore');
    await page.getByRole('button', { name: 'Place order' }).click();
    await page.waitForURL(/\/order\//, { timeout: 15000 });
    await snap('order-placed', true);
  });

  await step(page, 'store admin: the order arrives, then the kitchen closes', async () => {
    await page.setViewportSize(DESKTOP);
    await adminLogin(page);
    await go(page, '/admin/orders');
    await page.getByText('Ayesha Khan').first().waitFor();
    await snap('admin-orders');
    await go(page, '/admin/menu');
    await page.getByTestId('menu-page').waitFor();
    await page.getByRole('switch').first().click(); // Taking orders
    await page
      .getByText(/closed|not taking/i)
      .first()
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    await snap('admin-kitchen-closed', true);
    await page.setViewportSize(PHONE);
    await page.context().clearCookies();
    await page.evaluate(() => window.localStorage.clear());
    await go(
      page,
      `/product/${rows(`SELECT slug FROM products WHERE name = 'Mutton Karahi'`)[0].slug}`,
    );
    await page.getByRole('button', { name: 'Add to order' }).click();
    await page.keyboard.press('Escape');
    await go(page, '/checkout');
    await page.getByTestId('kitchen-closed').waitFor();
    await snap('checkout-kitchen-closed', true);
  });

  await step(page, 'put the test store back', async () => {
    await api.call('PUT', '/admin/restaurant', { open: true });
    sql(
      `UPDATE store_restaurant SET enabled = 0; UPDATE product_variants SET stock = 500; UPDATE products SET is_active = 1; UPDATE categories SET is_active = 1;`,
    );
    void productsApi;
    await page.setViewportSize(DESKTOP); // later sections expect a desktop window
  });
});
