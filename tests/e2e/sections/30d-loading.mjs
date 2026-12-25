import { BASE, adminLogin, eq, go, ok, section, step } from '../harness.mjs';

// Loading states: the thin top bar while a request is slow, and skeleton rows that give way to the data.
section('loading', async (page) => {
  await adminLogin(page);
  const slow = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  };

  await step(page, 'top bar and table skeleton show while products load slowly', async () => {
    await page.route('**/api/admin/products*', slow);
    await page.goto(`${BASE}/admin/products`, { waitUntil: 'commit' });
    await page.locator('[data-testid=loading]').first().waitFor({ timeout: 8000 });
    await page.waitForFunction(
      () => document.querySelector('[data-testid=top-progress]')?.classList.contains('on'),
      null,
      { timeout: 8000 },
    );
    await page.screenshot({ path: 'e2e-report/shot-loading-admin.png' });
    await page.unroute('**/api/admin/products*', slow);
  });

  await step(page, 'the skeleton is replaced by the data and the bar goes away', async () => {
    await page
      .locator('[data-testid=loading]')
      .first()
      .waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForFunction(
      () => !document.querySelector('[data-testid=top-progress]')?.classList.contains('on'),
      null,
      { timeout: 8000 },
    );
    ok(
      await page.locator('table, .dt, [data-testid=admin-products]').first().isVisible(),
      'list is shown',
    );
  });

  await step(page, 'a fast page never flashes the bar', async () => {
    await go(page, '/admin/products');
    eq(
      await page.evaluate(() =>
        document.querySelector('[data-testid=top-progress]').classList.contains('on'),
      ),
      false,
      'bar is off once loaded',
    );
  });

  await step(
    page,
    'branches, warehouses, loyalty, settings, reports and the dashboard show a loading shape too',
    async () => {
      const pages = [
        ['/admin/branches', '**/api/admin/branches*'],
        ['/admin/warehouses', '**/api/admin/warehouses*'],
        ['/admin/loyalty', '**/api/admin/loyalty*'],
        ['/admin/settings', '**/api/admin/settings*'],
        ['/admin/email', '**/api/admin/email*'],
        ['/admin/appearance', '**/api/admin/appearance*'],
        ['/admin/reports', '**/api/admin/reports/**'],
        ['/admin', '**/api/admin/dashboard*'],
      ];
      for (const [path, glob] of pages) {
        await page.route(glob, slow);
        await page.goto(BASE + path, { waitUntil: 'commit' });
        await page.locator('[data-testid=loading]').first().waitFor({ timeout: 8000 });
        await page.unroute(glob, slow);
        await page
          .locator('[data-testid=loading]')
          .first()
          .waitFor({ state: 'detached', timeout: 15000 });
      }
    },
  );
});
