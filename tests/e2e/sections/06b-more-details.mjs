import { RUN, adminLogin, api, eq, fill, go, ok, pickSelect, section, step } from '../harness.mjs';

// The pages open with what is needed and keep the rest folded. This section runs in its own
// browser context, without the "show all details" flag the other sections switch on.
section('more-details', async (_page, browser) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const shots = process.env.E2E_SHOTS;
  const shot = async (file) => {
    if (shots) await page.screenshot({ path: `${shots}/${file}.png`, fullPage: true });
  };
  const folded = (title) => page.locator(`[data-more="${title}"]`);
  const expanded = async (title) =>
    (await folded(title).getByTestId('more-toggle').getAttribute('aria-expanded')) === 'true';
  try {
    await adminLogin(page);
    await step(page, 'a product page opens with the essentials and folds the rest', async () => {
      await go(page, '/admin/products/new');
      await page.getByLabel('Product name').waitFor();
      for (const title of ['Pricing details', 'Description', 'Photos', 'Visibility'])
        ok(!(await expanded(title)), `${title} should start folded`);
      ok(await page.getByLabel('Selling price').isVisible(), 'selling price is an essential');
      await shot('product-folded');
    });
    await step(page, 'a product is created with only the essentials', async () => {
      const name = `E2E Essentials ${RUN}`;
      await fill(page, 'Product name', name);
      await pickSelect(page, 'Category', '');
      await fill(page, 'Selling price', 900);
      await fill(page, 'In stock', 3);
      await page.getByRole('button', { name: 'Create product' }).click();
      let row;
      for (let index = 0; index < 40 && !row; index++) {
        const list = (await api.call('GET', `/admin/products?q=${encodeURIComponent(name)}`)).json;
        row = (list.products || list.items || []).find((product) => product.name === name);
        if (!row) await page.waitForTimeout(250);
      }
      ok(row, 'product made from the essentials alone was not saved');
    });
    await step(page, 'a folded card opens on click and shows its field', async () => {
      await go(page, '/admin/products/new');
      await folded('Pricing details').getByTestId('more-toggle').click();
      ok(await expanded('Pricing details'), 'Pricing details did not open');
      ok(await page.getByLabel('Purchase price').isVisible(), 'purchase price not shown');
      await page.waitForTimeout(300); // let the chevron finish turning
      await shot('product-card-open');
    });
    await step(page, '"Show all details" opens everything and is remembered', async () => {
      await go(page, '/admin/products/new');
      await page.getByTestId('show-all-details').click();
      for (const title of ['Pricing details', 'Photos'])
        ok(await expanded(title), `${title} should be open`);
      await shot('product-all-open');
      await page.reload();
      await page.getByLabel('Product name').waitFor();
      ok(await expanded('Photos'), 'the choice was not remembered');
      await page.getByTestId('show-all-details').click();
      ok(!(await expanded('Photos')), 'Fold details did not fold');
    });
    await step(page, 'a failed save opens the folded cards', async () => {
      await go(page, '/admin/products/new');
      await page.getByLabel('Product name').waitFor();
      await page.route('**/api/admin/products', (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({
              status: 400,
              contentType: 'application/json',
              body: JSON.stringify({ error: 'The store said no.' }),
            })
          : route.continue(),
      );
      await fill(page, 'Product name', `E2E Refused ${RUN}`);
      await fill(page, 'Selling price', 500);
      await page.getByRole('button', { name: 'Create product' }).click();
      await page.getByText('The store said no.').first().waitFor({ timeout: 10000 });
      await page.unroute('**/api/admin/products');
      ok(await expanded('Pricing details'), 'cards should open after a failed save');
    });
    await step(
      page,
      'the promotion page folds shop display, schedule, code and visibility',
      async () => {
        await go(page, '/admin/promotions/new');
        await page.getByLabel('Name').first().waitFor();
        for (const title of ['Shop display', 'Schedule', 'Promo code', 'Visibility'])
          ok(!(await expanded(title)), `${title} should start folded`);
        await shot('promotion-folded');
      },
    );
    await step(page, 'settings keep delivery open and fold the rest', async () => {
      await go(page, '/admin/settings');
      await page.getByLabel('Delivery fee').first().waitFor();
      eq(await expanded('Returns'), false, 'Returns should start folded');
      await shot('settings-folded');
    });
    await step(page, 'the folded cards are readable on a phone', async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await go(page, '/admin/products/new');
      await page.getByLabel('Product name').waitFor();
      await folded('Photos').getByTestId('more-toggle').click();
      await shot('product-phone');
      await page.setViewportSize({ width: 1280, height: 900 });
    });
  } finally {
    await context.close();
  }
});
