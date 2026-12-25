import { adminLogin, go, ok, section, step } from '../harness.mjs';

section('wiki', async (page) => {
  await adminLogin(page);
  await step(page, 'help home lists the guides and search finds "coupon"', async () => {
    await go(page, '/admin/help');
    await page.getByRole('heading', { name: /Help & wiki/ }).waitFor();
    await page.getByLabel('Search the help').fill('coupon');
    await page
      .getByText(/Coupon codes/)
      .first()
      .waitFor();
  });
  await step(page, 'a typo still finds the right guide', async () => {
    await page.getByLabel('Search the help').fill('promotoin');
    await page
      .locator('.admin-main')
      .getByText(/Promotions/)
      .first()
      .waitFor();
  });
  await step(page, 'an article opens with its table of contents', async () => {
    await go(page, '/admin/help/purchase-price-profit');
    await page.getByRole('heading', { name: 'Purchase price and profit' }).waitFor();
    await page.getByLabel('On this page').waitFor();
  });
  await step(page, 'the profit calculator works out the margin', async () => {
    await page.getByText('Profit per item').waitFor();
    await page.getByText('Rs. 3,000').first().waitFor();
  });
  await step(page, 'Alt+H opens contextual help beside the page', async () => {
    await go(page, '/admin/products');
    await page.keyboard.press('Alt+h');
    await page.getByText(/Help: Products/).waitFor();
    await page.getByText('Add a product').first().waitFor();
    await page.keyboard.press('Escape');
    await page.getByText(/Help: Products/).waitFor({ state: 'detached' });
  });
  await step(page, 'keyboard practice ticks off shortcuts without navigating', async () => {
    await go(page, '/admin/help/keyboard-practice');
    await page.getByText(/of 12/).waitFor();
    for (const item of ['Control+k', 'Alt+o', 'Alt+p']) await page.keyboard.press(item);
    await page.getByText('3 of 12').waitFor();
    ok(/keyboard-practice/.test(page.url()), 'practice page must stay put');
  });
  await step(page, 'the start checklist remembers ticks after a reload', async () => {
    await go(page, '/admin/help/welcome');
    const box = page.getByRole('checkbox').first();
    await box.check();
    await page.reload();
    await page.waitForLoadState('networkidle').catch(() => {});
    ok(await page.getByRole('checkbox').first().isChecked(), 'tick was lost');
  });
});
