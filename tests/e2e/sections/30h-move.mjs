import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// Import from another shop (the Import page): connect to a (pretend) Shopify, practise, move products and orders, copy pictures, safe to repeat.
section('move', async (page) => {
  const TOKEN = 'shpat_test_token';
  const find = async (slug) =>
    (
      await api.call(
        'GET',
        `/admin/products?q=${encodeURIComponent(slug.replace(/-/g, ' '))}&limit=50`,
      )
    ).json.items?.find((item) => item.slug === slug);

  await step(
    page,
    'the connector refuses a wrong token and a store address that is not Shopify',
    async () => {
      const bad = await api.call('POST', '/admin/migrate/shopify/test', {
        creds: { domain: 'loom-co.myshopify.com', token: 'nope' },
      });
      eq(bad.status, 400, 'wrong token');
      ok(
        /did not accept the access token/.test(bad.json.error || bad.json.message),
        'plain message',
      );
      const notShopify = await api.call('POST', '/admin/migrate/shopify/page', {
        creds: { domain: 'x', token: TOKEN },
        entity: 'products',
        dry: true,
      });
      ok(notShopify.status === 200 || notShopify.status === 400, 'handled');
      eq(
        (await api.call('POST', '/admin/migrate/nowhere/test', { creds: {} })).status,
        404,
        'unknown source',
      );
      eq(
        (await api.call('GET', '/admin/migrate/sources', null, { auth: false })).status >= 400,
        true,
        'admin only',
      );
    },
  );

  await step(
    page,
    'the Import page option "From another shop" connects and shows what it found',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/import?from=shop');
      await page.getByTestId('move-domain').fill('loom-co.myshopify.com');
      await page.getByTestId('move-token').fill(TOKEN);
      await page.getByTestId('move-connect').click();
      await page.getByTestId('move-shop').waitFor({ timeout: 10000 });
      eq((await page.getByTestId('move-shop').innerText()).trim(), 'Loom & Co', 'shop name');
      ok(
        /3 products and 3 orders/.test(await page.getByTestId('move-found').innerText()),
        'counts shown',
      );
    },
  );

  await step(page, 'a practice run checks everything and saves nothing', async () => {
    await page.getByTestId('move-practice').click();
    await page.getByTestId('move-done').waitFor({ timeout: 30000 });
    ok(
      /Nothing was saved/.test(await page.getByTestId('move-done').innerText()),
      'says nothing saved',
    );
    eq(
      (await page.getByTestId('move-products-count').innerText()).trim(),
      '3 of 3',
      'products read',
    );
    eq(await find('linen-kurta'), undefined, 'no product saved');
    const orders = (await api.call('GET', '/admin/orders?limit=50')).json.items;
    ok(!orders.some((order) => order.order_number.startsWith('SH')), 'no order saved');
  });

  await step(
    page,
    'moving for real brings products, categories, variants and pictures',
    async () => {
      // a picture the owner linked from some other website is not Shopify's to move: it must stay exactly as it is
      const firstCat = ((await api.call('GET', '/admin/categories')).json.items || [])[0];
      const mine = await api.call('POST', '/admin/products', {
        category_id: firstCat.id,
        name: `Own picture ${RUN}`,
        price: 900,
        is_active: true,
        images: ['https://example.com/my-own-photo.jpg'],
        variants: [{ size: 'Standard', color: 'Standard', stock: 3, price: '' }],
      });
      eq(mine.status, 201, JSON.stringify(mine.json));
      await page.getByTestId('move-run').click();
      await page.getByTestId('move-images').waitFor({ timeout: 40000 });
      await page.getByText(/^Moved 3 of 3 products/).waitFor({ timeout: 40000 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: 'e2e-report/move-finished.png', fullPage: true });
      const key = await find('linen-kurta');
      ok(key, 'Linen Kurta is here');
      const full = (await api.call('GET', `/admin/products/${key.id}`)).json.product;
      eq(full.price, 3500, 'price');
      eq(full.compare_at_price, 4200, 'compare-at price');
      eq(full.variants.length, 3, 'three variants');
      const variant = full.variants.find(
        (currentVariant) => currentVariant.size === 'M' && currentVariant.color === 'Blue',
      );
      eq(variant.price, 3800, 'the dearer variant keeps its price');
      eq(variant.stock, 2, 'stock');
      eq(
        full.variants.find((currentVariant) => currentVariant.sku === 'KUR-M-W').cost_price,
        2000,
        'cost price',
      );
      ok(
        /Soft linen kurta\.\nMachine washable\./.test(full.description),
        'description without html',
      );
      ok(
        full.images.length === 2 && full.images.every((image) => image.startsWith('/api/media/')),
        `pictures copied: ${full.images}`,
      );
      const cats =
        (await api.call('GET', '/admin/categories')).json.items ||
        (await api.call('GET', '/admin/categories')).json.categories;
      const cat = cats.find((currentCat) => currentCat.name === 'Summer Kurtas');
      ok(cat, 'collection became a category');
      ok(String(cat.image_url).startsWith('/api/media/'), 'category picture copied');
      ok(
        !cats.some((currentCat) => /home page/i.test(currentCat.name)),
        'the home page collection is not a category',
      );
      const item = await find('leather-wallet');
      const wfull = (await api.call('GET', `/admin/products/${item.id}`)).json.product;
      eq(wfull.variants.length, 1, 'wallet has its one variant');
      eq(wfull.variants[0].sku, 'WAL-1', 'sku kept');
      const shawl = await find('winter-shawl');
      const sfull = (await api.call('GET', `/admin/products/${shawl.id}`)).json.product;
      eq(sfull.variants.length, 2, 'both shawl variants (one needed a second request)');
      eq(!!sfull.is_active, false, 'a draft stays hidden');
      const keep = (
        await api.call('GET', `/admin/products/${mine.json.product?.id || mine.json.id}`)
      ).json.product;
      eq(
        keep.images[0],
        'https://example.com/my-own-photo.jpg',
        'a picture from another website is left alone',
      );
      const media = await fetch(`${new URL(page.url()).origin}${full.images[0]}`);
      eq(media.status, 200, 'the copied picture is served');
    },
  );

  await step(
    page,
    'orders come over as past orders, with tracking and payment, and stock is untouched',
    async () => {
      const list = (await api.call('GET', '/admin/orders?limit=50')).json.items;
      const o1 = list.find((item) => item.order_number === 'SH1001');
      const o2 = list.find((item) => item.order_number === 'SH1002');
      const o3 = list.find((item) => item.order_number === 'SH1003');
      ok(o1 && o2 && o3, 'all three orders');
      eq(o1.status, 'delivered', 'fulfilled = delivered');
      eq(o3.status, 'cancelled', 'cancelled stays cancelled');
      const d1 = (await api.call('GET', `/admin/orders/${o1.id}`)).json.order;
      eq(d1.total, 6550, 'total');
      eq(d1.phone, '03005551234', 'phone in Pakistani form');
      eq(d1.payment_method, 'cod', 'cash on delivery');
      eq(d1.items[0].qty, 2, 'quantity');
      ok(d1.tracking?.tracking_number === 'TCS777', 'tracking kept');
      const d2 = (await api.call('GET', `/admin/orders/${o2.id}`)).json.order;
      eq(d2.payment_method, 'bank_transfer', 'bank transfer');
      eq(d2.payment?.status, 'paid', 'shown as paid');
      eq(d2.items.length, 2, 'both lines, even the product that no longer exists');
      const key = await find('linen-kurta');
      const full = (await api.call('GET', `/admin/products/${key.id}`)).json.product;
      eq(
        full.variants.find((variant) => variant.sku === 'KUR-M-W').stock,
        5,
        'stock was not reduced by the old orders',
      );
    },
  );

  await step(
    page,
    'a customer who signs up with the same email and phone sees their old order',
    async () => {
      const email = `hira.${RUN}@example.com`;
      // the imported order has hira@example.com: sign up with exactly that
      const reg = await api.call(
        'POST',
        '/auth/register',
        {
          name: 'Hira Anwar',
          email: 'hira@example.com',
          phone: '0300 5551234',
          password: 'Passw0rd!x',
        },
        { auth: false },
      );
      eq(reg.status, 201, JSON.stringify(reg.json));
      const mine = await api.call('GET', '/orders/mine', undefined, {
        auth: false,
        headers: { authorization: `Bearer ${reg.json.token}` },
      });
      ok(
        mine.json.items.some((item) => item.order_number === 'SH1001'),
        'SH1001 is in My orders',
      );
      void email;
    },
  );

  await step(
    page,
    'moving again is safe: products update, orders already here are skipped',
    async () => {
      await go(page, '/admin/import?from=shop');
      await page.getByTestId('move-domain').fill('loom-co.myshopify.com');
      await page.getByTestId('move-token').fill(TOKEN);
      await page.getByTestId('move-connect').click();
      await page.getByTestId('move-found').waitFor({ timeout: 10000 });
      await page.getByTestId('move-run').click();
      await page.getByText(/3 were already here/).waitFor({ timeout: 40000 });
      const list = (await api.call('GET', '/admin/orders?limit=100')).json.items;
      eq(
        list.filter((item) => item.order_number.startsWith('SH')).length,
        3,
        'no duplicate orders',
      );
      const prods = (await api.call('GET', '/admin/products?q=linen&limit=50')).json.items.filter(
        (item) => item.slug.startsWith('linen-kurta'),
      );
      eq(prods.length, 1, 'no duplicate product');
    },
  );
});
