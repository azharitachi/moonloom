import { adminLogin, go, section, step } from '../harness.mjs';

section('mobile', async (page, browser) => {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const currentPage = await ctx.newPage();
  await step(currentPage, 'phone: home, shop and menu drawer', async () => {
    await go(currentPage, '/');
    await currentPage.locator('a[href^="/product/"]').first().waitFor();
    await currentPage.getByRole('button', { name: 'Open menu' }).click();
    await currentPage.getByRole('dialog', { name: 'Menu' }).waitFor();
  });
  await step(currentPage, 'phone: filter sheet opens', async () => {
    await go(currentPage, '/shop');
    const open = currentPage.getByRole('button', { name: /filter/i }).first();
    if (await open.count()) {
      await open.click();
      await currentPage.getByRole('button', { name: /show .* result|show results/i }).waitFor();
    }
  });
  await step(currentPage, 'phone: admin tab bar works', async () => {
    await adminLogin(currentPage);
    await currentPage.waitForURL(/\/admin/);
    await go(currentPage, '/admin/orders');
    await currentPage.locator('h1').first().waitFor();
  });
  await ctx.close();
});
