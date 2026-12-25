import { api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// "Similar products": products like this one (category, filters, price, name) are listed on the product page, apart from "also viewed".
section('similar', async (page) => {
  const list = (await productsApi()).items;
  ok(list.length >= 3, 'need at least three products');
  const anchor =
    list.find(
      (item) => list.filter((entry) => entry.category_slug === item.category_slug).length >= 2,
    ) || list[0];
  const similar = async (slug, query = '') =>
    (await api.call('GET', `/products/${slug}/similar${query}`, null, { auth: false })).json;

  await step(page, 'the API lists other products, never the product itself', async () => {
    const currentSimilar = await similar(anchor.slug);
    ok(currentSimilar.items.length > 0, 'something similar is found');
    ok(!currentSimilar.items.some((item) => item.id === anchor.id), 'never lists itself');
    ok(
      currentSimilar.items.every((item) => item.slug && item.name && 'price' in item),
      'cards have what the grid needs',
    );
  });

  await step(page, 'same-category products come first', async () => {
    const currentSimilar = await similar(anchor.slug);
    const same = currentSimilar.items.filter(
      (item) => item.category_slug === anchor.category_slug,
    ).length;
    if (same)
      eq(
        currentSimilar.items[0].category_slug,
        anchor.category_slug,
        'a product of the same category leads',
      );
  });

  await step(
    page,
    'limit is respected and clamped; an unknown product gives an empty list',
    async () => {
      eq((await similar(anchor.slug, '?limit=1')).items.length, 1, 'limit 1');
      ok((await similar(anchor.slug, '?limit=999')).items.length <= 12, 'at most 12');
      eq((await similar('no-such-product-zzz')).items.length, 0, 'unknown product');
    },
  );

  await step(page, 'the product page shows the row and links to a similar product', async () => {
    await go(page, `/product/${anchor.slug}`);
    const row = page.locator('[data-testid=similar]');
    await row.waitFor({ timeout: 10000 });
    eq((await row.locator('h2').innerText()).trim(), 'Similar products', 'title');
    const currentSimilar = await similar(anchor.slug);
    ok(
      (await row.locator(`a[href="/product/${currentSimilar.items[0].slug}"]`).count()) > 0,
      'links to the first similar product',
    );
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-report/shot-similar.png' });
  });
});
