import {
  RUN,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  pickSelect,
  section,
  step,
  toastSeen,
} from '../harness.mjs';

section('products', async (page) => {
  await adminLogin(page);
  const name = `E2E Product ${RUN}`;
  let id;
  await step(page, 'create a product with purchase price and a variant', async () => {
    await go(page, '/admin/products/new');
    await fill(page, 'Product name', name);
    await pickSelect(page, 'Category', '');
    await fill(page, 'Selling price', 5000);
    await fill(page, 'Price before discount', 6500);
    await fill(page, 'Purchase price', 3000);
    await fill(page, 'Description', 'Created by the end-to-end test.');
    await page
      .getByPlaceholder(/Or paste an image link/)
      .fill('https://picsum.photos/seed/e2e/600/800');
    await page.getByRole('button', { name: 'Add link' }).click();
    await page.getByRole('switch', { name: 'This product has options' }).click();
    await page.getByText('Add a variant by hand').click();
    const card = page.locator('.vcard').first();
    await card.locator('label.field', { hasText: 'In stock' }).locator('input').fill('7');
    await card.locator('label.field', { hasText: 'Purchase price' }).locator('input').fill('3100');
    await page.getByRole('button', { name: 'Create product' }).click();
    await page.waitForURL(/\/admin\/products(\/|$)/, { timeout: 10000 });
    let row; // the address /admin/products/new already matches the pattern above, so wait until the product is really saved
    for (let index = 0; index < 40 && !row; index++) {
      const list = (await api.call('GET', `/admin/products?q=${encodeURIComponent(name)}`)).json;
      row = (list.products || list.items || []).find((product) => product.name === name);
      if (!row) await page.waitForTimeout(250);
    }
    ok(row, 'created product not found in the admin list');
    id = row.id;
  });
  await step(page, 'a product without options is created with just stock and SKU', async () => {
    const plainName = `E2E Plain ${RUN}`;
    await go(page, '/admin/products/new');
    await fill(page, 'Product name', plainName);
    await pickSelect(page, 'Category', '');
    await fill(page, 'Selling price', 800);
    await fill(page, 'In stock', 4);
    await fill(page, 'SKU', `PLAIN-${RUN}`);
    await page.getByRole('button', { name: 'Create product' }).click();
    let row;
    for (let index = 0; index < 40 && !row; index++) {
      const list = (await api.call('GET', `/admin/products?q=${encodeURIComponent(plainName)}`))
        .json;
      row = (list.products || list.items || []).find(
        (currentProduct) => currentProduct.name === plainName,
      );
      if (!row) await page.waitForTimeout(250);
    }
    ok(row, 'plain product not found');
    const { product } = (await api.call('GET', `/admin/products/${row.id}`)).json;
    eq(product.variants.length, 1, 'one hidden variant');
    eq(product.variants[0].stock, 4, 'stock');
    // saving again keeps the same variant (stock, carts and orders stay linked)
    const again = await api.call('PUT', `/admin/products/${row.id}`, {
      ...product,
      variants: [],
      stock: 9,
    });
    eq(again.json.product.variants[0].id, product.variants[0].id, 'same variant after a save');
    await api.call('DELETE', `/admin/products/${row.id}`);
  });
  await step(page, 'the saved product keeps both purchase prices', async () => {
    const { product } = (await api.call('GET', `/admin/products/${id}`)).json;
    eq(product.cost_price, 3000, 'product purchase price');
    eq(product.variants[0].cost_price, 3100, 'variant purchase price');
    eq(product.variants[0].stock, 7, 'stock');
  });
  await step(page, 'shoppers see the product but not its purchase price', async () => {
    const { slug } = (await api.call('GET', `/admin/products/${id}`)).json.product;
    const result = (await api.call('GET', `/products/${slug}`, null, { auth: false })).json;
    ok(!JSON.stringify(result).includes('cost_price'), 'cost_price leaked to shoppers');
    eq((result.product || result).price, 5000, 'public price');
  });
  await step(page, 'edit the price and hide the product', async () => {
    await go(page, `/admin/products/${id}`);
    await fill(page, 'Selling price', 5500);
    await page.getByRole('button', { name: 'Save product' }).click();
    await toastSeen(page, /saved/i);
    const { product } = (await api.call('GET', `/admin/products/${id}`)).json;
    eq(product.price, 5500, 'new price');
  });
  await step(page, 'product list search finds it', async () => {
    await go(page, '/admin/products');
    await page.getByPlaceholder('Search by product name…').fill(name);
    await page.getByText(name).first().waitFor();
  });
  await step(page, 'limits: a price above the maximum is refused by the server', async () => {
    const response = await api.call('PUT', `/admin/products/${id}`, { price: 99999999999 });
    ok(response.status >= 400 && response.status < 500, `expected a 4xx, got ${response.status}`);
  });
  await step(page, 'delete the product', async () => {
    const response = await api.call('DELETE', `/admin/products/${id}`);
    ok(response.status < 300, `delete returned ${response.status}`);
  });
});
