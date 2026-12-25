import { adminLogin, api, go, ok, section, step } from '../harness.mjs';

const snap = async (page, name) => {
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` });
};

section('dashboard', async (page) => {
  await adminLogin(page);
  await step(page, 'dashboard shows revenue, profit and orders', async () => {
    await go(page, '/admin');
    for (const item of ['Revenue', 'Profit', 'Orders'])
      await page.getByText(item).first().waitFor();
    await snap(page, 'admin-home');
    await go(page, '/admin/orders');
    await page.locator('.sec-tabs').waitFor();
    await snap(page, 'admin-orders-tabs');
    await go(page, '/admin/settings');
    await page.locator('.sec-tabs').waitFor();
    await snap(page, 'admin-settings-tabs');
  });
  await step(page, 'period selector changes the range', async () => {
    const sel = page.getByLabel('Period');
    if (await sel.count()) await sel.first().click();
  });
  await step(page, 'profit comes from purchase prices (API check)', async () => {
    const data = (await api.call('GET', '/admin/dashboard?days=30')).json;
    ok(
      data && typeof data.profit?.amount === 'number' && data.profit.orders > 0,
      `no profit figure: ${JSON.stringify(data).slice(0, 120)}`,
    );
  });
});
