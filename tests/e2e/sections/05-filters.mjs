import { RUN, adminLogin, api, fill, go, ok, section, step } from '../harness.mjs';

section('filters', async (page) => {
  await adminLogin(page);
  const label = `E2E Material ${RUN}`.slice(0, 40);
  await step(page, 'create a custom filter with values', async () => {
    await go(page, '/admin/filters');
    await page
      .getByRole('button', { name: /new filter|add filter|add/i })
      .first()
      .click();
    await fill(page, 'Filter name', label);
    const add = page.getByPlaceholder(/Type options/i).first();
    for (const item of ['Cotton', 'Silk']) {
      await add.fill(item);
      await add.press('Enter');
    }
    await page.getByRole('button', { name: /create filter/i }).click();
    await page.getByText(label).first().waitFor();
  });
  await step(page, 'it is saved', async () => {
    const item = (await api.call('GET', '/admin/filters')).json;
    ok(JSON.stringify(item).includes(label), 'filter not saved');
  });
  await step(page, 'delete the filter', async () => {
    await page.getByText(label).first().click();
    await page
      .getByRole('button', { name: /^delete$/i })
      .first()
      .click();
    await page
      .getByRole('button', { name: /^Delete \w+/ })
      .last()
      .click();
    await page.getByText(label).first().waitFor({ state: 'detached', timeout: 8000 });
  });
});
