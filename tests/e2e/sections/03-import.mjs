import { BASE, adminLogin, api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

section('import', async (page) => {
  await adminLogin(page);
  await step(page, 'check the sample store file (nothing is saved)', async () => {
    await go(page, '/admin/import');
    await page.locator('input[type=file]').setInputFiles('web/public/sample-store.xlsx');
    await page.getByRole('button', { name: 'Check file' }).click();
    await page
      .getByText(/24 products|24 new|Products/i)
      .first()
      .waitFor({ timeout: 20000 });
    eq(
      (await productsApi()).total ?? (await productsApi()).products?.length ?? 0,
      0,
      'products before the real import',
    );
  });
  await step(page, 'import the sample store', async () => {
    await page.getByRole('button', { name: 'Check file' }).click();
    await page
      .getByRole('button', { name: 'Import now' })
      .and(page.locator(':enabled'))
      .waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Import now' }).click();
    // pictures given as web addresses are copied into R2 first, so the import can take a while: wait for the products themselves
    let total = 0;
    for (let wait = 0; wait < 120 && total < 24; wait += 1) {
      await page.waitForTimeout(1000);
      const current = await productsApi();
      total = current.total ?? current.products.length;
    }
    eq(total, 24, 'products after import');
  });
  await step(page, 'purchase prices came in from the Excel file', async () => {
    const list = (await api.call('GET', '/admin/products?limit=100')).json;
    const rows = list.products || list.items || [];
    ok(rows.length >= 20, 'admin product list is empty');
    const one = (await api.call('GET', `/admin/products/${rows[0].id}`)).json.product;
    ok(one.cost_price > 0, 'product has no purchase price after import');
  });
  await step(page, 're-importing the same file updates, does not duplicate', async () => {
    await go(page, '/admin/import');
    await page.locator('input[type=file]').setInputFiles('web/public/sample-store.xlsx');
    await page.getByRole('button', { name: 'Check file' }).click();
    await page
      .getByRole('button', { name: 'Import now' })
      .and(page.locator(':enabled'))
      .waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: 'Import now' }).click();
    await page
      .getByText(/imported|done|applied|success/i)
      .first()
      .waitFor({ timeout: 30000 });
    const currentProductsApi = await productsApi();
    eq(
      currentProductsApi.total ?? currentProductsApi.products.length,
      24,
      'products after second import',
    );
  });
  await step(page, 'template downloads are available', async () => {
    for (const item of ['/sample-store.xlsx', '/blank-template.xlsx']) {
      const response = await fetch(BASE + item);
      eq(response.status, 200, item);
    }
  });
});
