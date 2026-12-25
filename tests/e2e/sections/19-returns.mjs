import {
  BASE,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  productsApi,
  section,
  shopper,
  shopperLogin,
  step,
  accountTab,
} from '../harness.mjs';

section('returns', async (page) => {
  const prods = (await productsApi()).products || (await productsApi()).items;
  // the product with the most stock, so the orders below never run out
  let full = null;
  for (const pr of prods) {
    const { product } = (await api.call('GET', `/admin/products/${pr.id}`)).json;
    if (
      !full ||
      Math.max(...product.variants.map((currentVariant) => currentVariant.stock)) >
        Math.max(...full.variants.map((currentVariant) => currentVariant.stock))
    )
      full = product;
  }
  full.variants.sort((left, right) => right.stock - left.stock);
  const variant = () =>
    api
      .call('GET', `/admin/products/${full.id}`)
      .then((response) =>
        response.json.product.variants.find(
          (currentVariant) => currentVariant.id === full.variants[0].id,
        ),
      );
  const shopperToken = async () =>
    (
      await api.call(
        'POST',
        '/auth/login',
        { email: shopper.email, password: shopper.password },
        { auth: false },
      )
    ).json.token;
  const asShopper = async (method, path, body) =>
    api.call(method, path, body, {
      auth: false,
      headers: { authorization: `Bearer ${await shopperToken()}` },
    });
  const deliveredOrder = async (qty = 1) => {
    const currentAsShopper = await asShopper('POST', '/orders', {
      customer: { name: shopper.name, email: shopper.email, phone: shopper.phone },
      shipping: { address: '7 Garden Town', city: 'Lahore' },
      paymentMethod: 'cod',
      items: [{ variantId: full.variants[0].id, qty }],
    });
    ok(
      currentAsShopper.status === 201,
      `order: ${currentAsShopper.status} ${JSON.stringify(currentAsShopper.json)}`,
    );
    const { id } = currentAsShopper.json.order;
    for (const st of ['confirmed', 'shipped', 'delivered'])
      ok(
        (await api.call('PATCH', `/admin/orders/${id}/status`, { status: st })).status < 300,
        `status ${st}`,
      );
    return currentAsShopper.json.order;
  };
  let ord;
  await step(
    page,
    'only a delivered order can be returned, and only while returns are on',
    async () => {
      const currentAsShopper = await asShopper('POST', '/orders', {
        customer: { name: shopper.name, email: shopper.email, phone: shopper.phone },
        shipping: { address: '7 Garden Town', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId: full.variants[0].id, qty: 1 }],
      });
      const early = await asShopper(
        'POST',
        `/account/orders/${currentAsShopper.json.order.id}/return`,
        {
          items: [{ id: 'x', qty: 1 }],
          reason: 'Other',
        },
      );
      eq(early.status, 403, 'return before delivery');
      ord = await deliveredOrder(2);
      ok(
        (await api.call('PUT', '/admin/settings', { return_days: 0 })).status < 300,
        'switch returns off',
      );
      const off = await asShopper('POST', `/account/orders/${ord.id}/return`, {
        items: [{ id: 'x', qty: 1 }],
        reason: 'Other',
      });
      eq(off.status, 403, 'return while switched off');
      ok(
        (await api.call('PUT', '/admin/settings', { return_days: 7 })).status < 300,
        'switch returns on',
      );
    },
  );
  await step(page, 'the customer asks for a return from My orders', async () => {
    await shopperLogin(page);
    await go(page, '/shopper');
    await accountTab(page, 'orders');
    await page.getByRole('button', { name: 'Return items' }).first().click();
    await page.locator('.rtn-line input[type=checkbox]').first().check();
    await page.locator('.rtn-line .select-trigger').first().click();
    await page.getByRole('option', { name: '1', exact: true }).click();
    eq(
      await page.locator('.sheet select, .sheet-body select').count(),
      0,
      'the return form must use the app dropdown, not a native one',
    );
    await page.getByRole('button', { name: 'Send return request' }).click();
    await page.getByText('Choose a reason for the return').first().waitFor({ timeout: 4000 }); // a reason is required
    await page
      .locator('.sheet .field', {
        has: page.locator('.field-label', { hasText: 'Why are you returning it?' }),
      })
      .locator('.select-trigger')
      .click();
    await page.getByRole('option', { name: 'Damaged' }).first().click();
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    await page.locator('.rmedia-add input[type=file]').setInputFiles([
      { name: 'damage.png', mimeType: 'image/png', buffer: png },
      {
        name: 'clip.webm',
        mimeType: 'video/webm',
        buffer: Buffer.from('not-a-real-video-but-the-type-is-right'),
      },
    ]);
    await page.locator('.rmedia-item img').first().waitFor({ timeout: 8000 });
    await page.locator('.rmedia-item video').first().waitFor({ timeout: 8000 });
    if (process.env.E2E_SHOTS) await page.screenshot({ path: 'e2e-report/shot-return-panel.png' });
    const box = await page.locator('.sheet-drawer').boundingBox();
    ok(
      box && box.x > 600 && box.height >= 850,
      'the return form opens as a side panel on the right',
    );
    await page.getByRole('button', { name: 'Send return request' }).click();
    await page.getByText('Return requested').first().waitFor({ timeout: 8000 });
    const cat = (await api.call('GET', '/admin/orders?limit=30')).json;
    const row = (cat.orders || cat.items).find((order) => order.id === ord.id);
    eq(row.returns.length, 1, 'return saved');
    eq(row.returns[0].media.length, 2, 'photo and video saved');
    eq(
      row.returns[0].media
        .map((item) => item.kind)
        .sort()
        .join(),
      'image,video',
      'media kinds',
    );
    eq(row.returns[0].items[0].qty, 1, 'qty');
    eq(row.returns[0].status, 'requested', 'status');
  });
  await step(
    page,
    "return uploads accept only photos and videos, and only this store's own files",
    async () => {
      const currentShopperToken = await shopperToken();
      const send = async (file, headers) => {
        const item = new FormData();
        item.append('file', file);
        const response = await fetch(`${BASE}/api/account/uploads`, {
          method: 'POST',
          headers: { origin: BASE, 'x-app-token': await api.appToken(), ...headers },
          body: item,
        });
        return response.status;
      };
      eq(
        await send(new Blob(['x'], { type: 'application/pdf' }), {
          authorization: `Bearer ${currentShopperToken}`,
        }),
        400,
        'a PDF',
      );
      eq(await send(new Blob(['x'], { type: 'image/png' }), {}), 401, 'not signed in');
      const mine = (await asShopper('GET', '/orders/mine')).json.items.find(
        (item) => item.id === ord.id,
      );
      const line = mine.items[0];
      const bad = await asShopper('POST', `/account/orders/${ord.id}/return`, {
        items: [{ id: line.id, qty: 1 }],
        reason: 'Other',
        media: ['https://evil.example/x.png'],
      });
      eq(bad.status, 400, 'a link to another site');
      const many = await asShopper('POST', `/account/orders/${ord.id}/return`, {
        items: [{ id: line.id, qty: 1 }],
        reason: 'Other',
        media: Array(6).fill('/api/media/returns/11111111-1111-1111-1111-111111111111.png'),
      });
      eq(many.status, 400, 'more than five files');
    },
  );
  await step(page, 'the same items cannot be returned twice, but the rest can', async () => {
    const object = (await asShopper('GET', '/orders/mine')).json.items.find(
      (item) => item.id === ord.id,
    );
    const line = object.items[0];
    const again = await asShopper('POST', `/account/orders/${ord.id}/return`, {
      items: [{ id: line.id, qty: 2 }],
      reason: 'Wrong item',
    });
    eq(again.status, 400, 'asking for more than is left');
    ok(object.return_info.ok, 'one unit is still returnable');
  });
  await step(
    page,
    'the seller approves, then marks the return as received: stock is back and the refund is saved',
    async () => {
      const before = (await variant()).stock;
      await adminLogin(page);
      await go(page, '/admin/orders');
      await page.getByText(ord.order_number).first().click();
      await page.getByRole('button', { name: 'Approve' }).click();
      await page.getByText('approved').first().waitFor({ timeout: 6000 });
      await page.getByRole('button', { name: 'Mark as received' }).first().click();
      await fill(page, 'Refund', '1234');
      await page.getByRole('button', { name: 'Mark as received' }).last().click();
      await page.getByText('Refund:').first().waitFor({ timeout: 8000 });
      eq((await variant()).stock, before + 1, 'stock after a restocked return');
      const { order } = (await api.call('GET', `/admin/orders/${ord.id}`)).json;
      eq(order.returns[0].status, 'received', 'return status');
      eq(order.returns[0].refund, 1234, 'refund');
      eq(order.status, 'delivered', 'half the order is still with the customer');
    },
  );
  await step(page, 'the seller can refuse a return, and must say why', async () => {
    const o2 = await deliveredOrder(1);
    const req = await asShopper('POST', `/account/orders/${o2.id}/return`, {
      items: [
        { id: (await api.call('GET', `/admin/orders/${o2.id}`)).json.order.items[0].id, qty: 1 },
      ],
      reason: 'Changed my mind',
    });
    eq(req.status, 201, 'request');
    const rid = req.json.order.returns[0].id;
    eq(
      (await api.call('PATCH', `/admin/orders/returns/${rid}`, { action: 'reject' })).status,
      400,
      'refusing without a reason',
    );
    const done = await api.call('PATCH', `/admin/orders/returns/${rid}`, {
      action: 'reject',
      note: 'Worn items cannot be returned',
    });
    eq(done.status, 200, 'refuse');
    eq(done.json.ret.status, 'rejected', 'status');
    const mine = (await asShopper('GET', '/orders/mine')).json.items.find(
      (item) => item.id === o2.id,
    );
    eq(
      mine.returns[0].seller_note,
      'Worn items cannot be returned',
      'the customer sees the reason',
    );
    ok(mine.return_info.ok, 'a refused return frees the item to be requested again');
  });
  await step(
    page,
    'the seller marks a whole delivered order as returned: it leaves the revenue and cannot be changed',
    async () => {
      const o3 = await deliveredOrder(1);
      const rev = async () => (await api.call('GET', '/admin/dashboard')).json.revenue;
      const before = await rev();
      await adminLogin(page);
      await go(page, '/admin/orders');
      await page.getByText(o3.order_number).first().click();
      await page
        .getByText('Move this order to')
        .locator('xpath=..')
        .getByRole('button', { name: /^returned$/i })
        .click();
      await page
        .getByText(/Mark .* as returned/)
        .first()
        .waitFor();
      await page.locator('.rtn-line input[type=checkbox]').first().check();
      await page.getByRole('button', { name: 'Mark as returned' }).last().click();
      await page.getByText('Marked as returned').first().waitFor({ timeout: 8000 });
      const { order } = (await api.call('GET', `/admin/orders/${o3.id}`)).json;
      eq(order.status, 'returned', 'order status');
      eq(order.returns[0].by_seller, true, 'recorded by the seller');
      eq(order.returns[0].status, 'received', 'return status');
      eq(await rev(), before - o3.total, 'revenue drops by the returned order');
      eq(
        (await api.call('PATCH', `/admin/orders/${o3.id}/status`, { status: 'shipped' })).status,
        400,
        'a returned order cannot change status',
      );
      eq(
        (await api.call('PATCH', `/admin/orders/${o3.id}/status`, { status: 'returned' })).status,
        400,
        'returned only through "Mark as returned"',
      );
    },
  );
});
