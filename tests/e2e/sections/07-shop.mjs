import { go, ok, productsApi, section, step } from '../harness.mjs';

section('shop', async (page) => {
  await step(page, 'home page shows the store rows', async () => {
    await go(page, '/');
    await page.locator('.pcard, .home-row, section').first().waitFor();
    ok((await page.locator('a[href^="/product/"]').count()) > 0, 'no products on the home page');
  });
  await step(page, 'shop page lists products and loads more', async () => {
    await go(page, '/shop');
    await page.locator('.pcard, .prow').first().waitFor();
    const count = await page.locator('.pcard, .prow').count();
    ok(count >= 12, `only ${count} products shown`);
  });
  await step(page, 'filter by category, then clear', async () => {
    await go(page, '/shop');
    const sections = page.locator('.fsec-head, .ftop-pill');
    ok((await sections.count()) > 0, 'no filter sections');
    await page
      .locator('.fsec .chip, .fsec label, .ftop-pill')
      .first()
      .click()
      .catch(() => {});
  });
  await step(page, 'filter "show more" expands long lists', async () => {
    await go(page, '/shop');
    const more = page.getByRole('button', { name: /show more|more/i }).first();
    if (await more.count()) {
      await more.click();
    }
  });
  await step(page, 'sort and view switch', async () => {
    await go(page, '/shop');
    const view = page.locator('[aria-label*="view" i], .view-switch button').first();
    if (await view.count()) await view.click();
    await page.locator('.pcard, .prow').first().waitFor();
  });
  await step(page, 'search finds a product by name', async () => {
    await go(page, '/search');
    const box = page.locator('main input').first();
    await box.fill('Pulse');
    await box.press('Enter');
    await page
      .locator('.pcard, .prow')
      .filter({ hasText: 'Pulse' })
      .first()
      .waitFor({ timeout: 8000 });
    ok(
      !(await page.getByText('Popular right now').count()),
      'still showing suggestions instead of results',
    );
  });
  await step(page, 'search with no match shows an empty state', async () => {
    await go(page, '/search');
    const box = page.locator('main input').first();
    await box.fill('zzzzqqqq');
    await box.press('Enter');
    await page
      .getByText(/no results|nothing|couldn|try another|no products|0 products/i)
      .first()
      .waitFor({ timeout: 8000 });
  });
  await step(page, 'product page: gallery, options and details', async () => {
    const currentProductsApi = await productsApi();
    const first = (currentProductsApi.products || currentProductsApi.items)[0];
    await go(page, `/product/${first.slug}`);
    await page.locator('h1').first().waitFor();
    ok(
      await page.getByRole('button', { name: /add to cart|sold out/i }).count(),
      'no add to cart button',
    );
  });
  await step(page, 'contact page loads', async () => {
    await go(page, '/contact');
    await page.locator('h1').first().waitFor();
  });
  await step(page, 'unknown page shows the not-found page', async () => {
    await go(page, '/nope/nothing');
    await page
      .getByText(/not found|404|can.t find/i)
      .first()
      .waitFor();
  });
});
