import { api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// "People who viewed this also viewed": visitors who open the same products make them related; a product nobody pairs with falls back to its category.
section('also-viewed', async (page) => {
  const list = (await productsApi()).items;
  ok(list.length >= 4, 'need at least four products');
  const [tee, currentTee, Cell, Dialog] = list;
  const id = (number) => `e2e-${number}-${Math.random().toString(36).slice(2, 12)}`.padEnd(20, '0');
  const view = (product, value) =>
    api.call('POST', `/products/${product.slug}/view`, { visitor: value }, { auth: false });
  const also = async (product) =>
    (await api.call('GET', `/products/${product.slug}/also-viewed`, null, { auth: false })).json;

  await step(page, 'views are accepted, and a made-up visitor id is ignored', async () => {
    eq((await view(tee, id('x'))).status, 201, 'view recorded');
    eq((await view(tee, 'short')).status, 201, 'bad id is quietly ignored');
  });

  await step(
    page,
    'visitors who looked at A and B make B the first thing shown for A',
    async () => {
      for (let index = 0; index < 3; index += 1) {
        const other = id(`ab${index}`);
        await view(tee, other);
        await view(currentTee, other);
      }
      const value = id('ac');
      await view(tee, value);
      await view(Cell, value);
      const currentAlso = await also(tee);
      eq(currentAlso.viewed, true, 'marked as viewed together');
      eq(currentAlso.items[0].id, currentTee.id, 'most shared visitors first');
      ok(!currentAlso.items.some((item) => item.id === tee.id), 'never lists the product itself');
      ok(
        currentAlso.items.some((item) => item.id === Cell.id),
        'the one-visitor product is listed after',
      );
    },
  );

  await step(page, 'a product with no shared views is topped up from its category', async () => {
    const currentAlso = await also(Dialog);
    ok(currentAlso.items.length > 0 || list.length < 3, 'row is not empty');
    ok(!currentAlso.items.some((item) => item.id === Dialog.id), 'never lists itself');
  });

  await step(page, 'the product page shows the row and links to the related product', async () => {
    await go(page, `/product/${tee.slug}`);
    const row = page.locator('[data-testid=also-viewed]');
    await row.waitFor({ timeout: 10000 });
    ok(
      /also viewed/i.test(await row.locator('h2').innerText()),
      'titled people who viewed this also viewed',
    );
    ok((await row.locator(`a[href="/product/${currentTee.slug}"]`).count()) > 0, 'links to B');
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-report/shot-also-viewed.png' });
  });
});
