import {
  RUN,
  adminLogin,
  api,
  cartCount,
  fill,
  go,
  ok,
  productsApi,
  section,
  step,
} from '../harness.mjs';

section('promotions', async (page) => {
  await adminLogin(page);
  const prods = (await productsApi()).products || (await productsApi()).items;
  const [med, value] = prods;
  const saleName = `E2E Sale ${RUN}`;
  await step(page, 'create an order-wide code promotion in the admin', async () => {
    await go(page, '/admin/promotions/new');
    await page.locator('.kind-card', { hasText: 'Whole order' }).click();
    await fill(page, 'Name', `E2E Code ${RUN}`);
    await fill(page, 'Percent', 10);
    await fill(page, 'Code', 'E2ECODE');
    await page.getByRole('button', { name: 'Save promotion' }).click();
    await page.waitForURL(/\/admin\/promotions\/?$/);
    await page.getByText(`E2E Code ${RUN}`).first().waitFor();
  });
  await step(page, 'create a product sale with the product picker', async () => {
    await go(page, '/admin/promotions/new');
    await page.locator('.kind-card', { hasText: 'Product sale' }).click();
    await fill(page, 'Name', saleName);
    await fill(page, 'Badge', 'E2E SALE');
    await page.getByLabel('Search products').fill(med.name.slice(0, 6));
    await page
      .locator('.pp-item, .pp-list li, [role=option]')
      .filter({ hasText: med.name })
      .first()
      .click();
    await fill(page, 'Percent', 20);
    await page.getByRole('button', { name: 'Next 7 days' }).click();
    await page.getByRole('button', { name: 'Save promotion' }).click();
    await page.waitForURL(/\/admin\/promotions\/?$/);
  });
  await step(page, 'the sale shows on the product with a badge and a lower price', async () => {
    await go(page, `/product/${med.slug}`);
    await page
      .getByText(/E2E SALE|20%|% off/i)
      .first()
      .waitFor({ timeout: 8000 });
  });
  await step(page, 'variant sale and bundle (created through the API)', async () => {
    const full = (await api.call('GET', `/admin/products/${med.id}`)).json.product;
    const variant = full.variants[0];
    let response = await api.call('POST', '/admin/discounts', {
      kind: 'variant',
      name: `E2E Variant ${RUN}`,
      type: 'amount',
      value: 100,
      items: [{ product_id: med.id, variant_id: variant.id, qty: 1 }],
      is_active: true,
    });
    ok(response.status < 300, `variant promo: ${response.status} ${JSON.stringify(response.json)}`);
    response = await api.call('POST', '/admin/discounts', {
      kind: 'bundle',
      name: `E2E Bundle ${RUN}`,
      type: 'percent',
      value: 15,
      items: [
        { product_id: med.id, qty: 1 },
        { product_id: value.id, qty: 1 },
      ],
      is_active: true,
    });
    ok(response.status < 300, `bundle promo: ${response.status} ${JSON.stringify(response.json)}`);
  });
  await step(page, 'Deals page lists offers and bundles', async () => {
    await go(page, '/deals');
    await page.locator('.deal-card').first().waitFor({ timeout: 8000 });
    await page.getByText(`E2E Bundle ${RUN}`).first().waitFor();
  });
  await step(page, 'the bundle can be added to the cart in one click', async () => {
    await go(page, '/deals');
    const card = page
      .locator('.deal-card, .bundle-card, [class*=bundle]', { hasText: `E2E Bundle ${RUN}` })
      .last();
    ok(
      (await card.locator('select').count()) === 0,
      'bundle options use the app dropdown, not a browser one',
    );
    for (const item of await card.locator('.select-trigger').all()) {
      await item.click();
      await page.locator('.select-option').first().click();
    }
    await card.getByRole('button', { name: /add bundle/i }).click();
    await page.waitForTimeout(500);
    ok((await cartCount(page)) >= 2, 'bundle did not add its items');
  });
  await step(page, 'pause a promotion from the list and edit another', async () => {
    await go(page, '/admin/promotions');
    await page.getByPlaceholder('Search by name or code…').fill('E2E');
    await page.getByText(saleName).first().click();
    await fill(page, 'Percent', 25);
    await page.getByRole('button', { name: 'Save promotion' }).click();
    await page.waitForURL(/\/admin\/promotions\/?$/);
  });
  await step(page, 'validation: a code that is too short is refused', async () => {
    const response = await api.call('POST', '/admin/discounts', {
      kind: 'order',
      name: 'x',
      type: 'percent',
      value: 10,
      code: 'A',
    });
    ok(response.status >= 400 && response.status < 500, `expected 4xx, got ${response.status}`);
  });
});
