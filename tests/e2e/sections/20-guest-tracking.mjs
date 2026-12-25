import {
  BASE,
  RUN,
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

section('guest-tracking', async (page) => {
  const prods = (await productsApi()).products || (await productsApi()).items;
  let full = null;
  for (const pr of prods) {
    const { product } = (await api.call('GET', `/admin/products/${pr.id}`)).json;
    if (
      !full ||
      Math.max(...product.variants.map((variant) => variant.stock)) >
        Math.max(...full.variants.map((variant) => variant.stock))
    )
      full = product;
  }
  full.variants.sort((left, right) => right.stock - left.stock);
  const guestOrder = async (item) => {
    const response = await api.call(
      'POST',
      '/orders',
      {
        customer: item,
        shipping: { address: '1 Test Road', city: 'Karachi' },
        paymentMethod: 'cod',
        items: [{ variantId: full.variants[0].id, qty: 1 }],
      },
      { auth: false },
    );
    ok(response.status === 201, `guest order: ${response.status} ${JSON.stringify(response.json)}`);
    return response.json.order;
  };
  const track = (number, phone, ip) =>
    api.call(
      'POST',
      '/orders/track',
      { number, phone },
      { auth: false, headers: ip ? { 'x-forwarded-for': ip } : {} },
    );
  const bearer = (token) => ({ auth: false, headers: { authorization: `Bearer ${token}` } });
  const signUp = async (currentShopper) => {
    const response = await api.call(
      'POST',
      '/auth/register',
      {
        name: currentShopper.name,
        email: currentShopper.email,
        phone: currentShopper.phone,
        password: 'Passw0rd!x',
      },
      { auth: false },
    );
    ok(response.status === 201, `register ${response.status} ${JSON.stringify(response.json)}`);
    return response.json.token;
  };
  const object = { name: 'Guest Gita', email: `gita.${RUN}@example.com`, phone: '+92 321 5550101' };
  let ord;

  await step(
    page,
    'a guest finds the order by its number and phone, whatever the phone format',
    async () => {
      ord = await guestOrder(object);
      const currentTrack = await track(ord.order_number, '0321-5550101');
      eq(currentTrack.status, 200, 'track');
      eq(currentTrack.json.order.id, ord.id, 'same order');
      ok(!('ip' in currentTrack.json.order), 'no network address in the answer');
      ok(!JSON.stringify(currentTrack.json).includes('cost_price'), 'no cost price in the answer');
      eq(
        (await track(ord.order_number.toLowerCase(), '3215550101')).status,
        200,
        'lower case number, no leading zero',
      );
    },
  );
  await step(page, 'a wrong phone or an unknown number reveals nothing', async () => {
    const currentTrack = await track(ord.order_number, '0300 0000000');
    const response = await track('ML-000000-0000', object.phone);
    eq(currentTrack.status, 404, 'wrong phone');
    eq(response.status, 404, 'unknown number');
    eq(currentTrack.json.error, response.json.error, 'same message either way');
    eq((await track(ord.order_number, '')).status, 404, 'no phone');
  });
  await step(page, 'the tracking page shows the order and its progress', async () => {
    await go(page, `/track?number=${encodeURIComponent(ord.order_number)}`);
    await fill(page, 'Phone number', '0321 5550101');
    await page.getByRole('button', { name: 'Find my order' }).click();
    await page.locator('.ocard', { hasText: ord.order_number }).waitFor({ timeout: 8000 });
    ok(await page.getByText('Placed').first().isVisible(), 'progress shown');
    await go(page, `/track?number=${encodeURIComponent(ord.order_number)}`);
    await fill(page, 'Phone number', '0300 9999999');
    await page.getByRole('button', { name: 'Find my order' }).click();
    await page.getByText('We could not find an order').first().waitFor({ timeout: 8000 });
  });
  await step(page, 'a guest asks for a return from the tracking page, with a photo', async () => {
    for (const st of ['confirmed', 'shipped', 'delivered'])
      ok(
        (await api.call('PATCH', `/admin/orders/${ord.id}/status`, { status: st })).status < 300,
        `status ${st}`,
      );
    await go(page, `/track?number=${encodeURIComponent(ord.order_number)}`);
    await fill(page, 'Phone number', object.phone);
    await page.getByRole('button', { name: 'Find my order' }).click();
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: 'e2e-report/shot-track.png', fullPage: true });
    await page.getByRole('button', { name: 'Return items' }).click();
    await page.locator('.rtn-line input[type=checkbox]').first().check();
    await page
      .locator('.sheet .field', {
        has: page.locator('.field-label', { hasText: 'Why are you returning it?' }),
      })
      .locator('.select-trigger')
      .click();
    await page.getByRole('option', { name: 'Does not fit' }).first().click();
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    );
    await page
      .locator('.rmedia-add input[type=file]')
      .setInputFiles([{ name: 'fit.png', mimeType: 'image/png', buffer: png }]);
    await page.locator('.rmedia-item img').first().waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Send return request' }).click();
    await page.getByText('Return requested').first().waitFor({ timeout: 8000 });
    const cat = (await api.call('GET', '/admin/orders?limit=50')).json;
    const row = (cat.orders || cat.items).find((order) => order.id === ord.id);
    eq(row.returns.length, 1, 'return saved');
    eq(row.returns[0].media.length, 1, 'photo saved');
    ok(!row.returns[0].by_seller, 'asked by the customer');
  });
  await step(page, 'a guest cannot upload or return for an order that is not theirs', async () => {
    const item = new FormData();
    item.append('number', ord.order_number);
    item.append('phone', '0300 0000000');
    item.append('file', new Blob(['x'], { type: 'image/png' }));
    const up = await fetch(`${BASE}/api/orders/track/uploads`, {
      method: 'POST',
      headers: { origin: BASE, 'x-app-token': await api.appToken() },
      body: item,
    });
    eq(up.status, 404, 'upload with the wrong phone');
    const ret = await api.call(
      'POST',
      '/orders/track/return',
      {
        number: ord.order_number,
        phone: '0300 0000000',
        items: [{ id: 'x', qty: 1 }],
        reason: 'Other',
      },
      { auth: false },
    );
    eq(ret.status, 404, 'return with the wrong phone');
  });
  await step(
    page,
    'a phone added to the profile later adds the earlier guest orders; a badly formed phone is refused at checkout',
    async () => {
      const later = {
        name: 'Phone Later',
        email: `later.${RUN}@example.com`,
        phone: '0345 7778899',
      };
      const o3 = await guestOrder(later);
      const t3 = await signUp({ ...later, phone: '' });
      const mine = async () =>
        (await api.call('GET', '/orders/mine', undefined, bearer(t3))).json.items;
      ok(!(await mine()).some((item) => item.id === o3.id), 'no phone yet: not added');
      eq(
        (
          await api.call(
            'PUT',
            '/account/profile',
            { name: later.name, phone: '+92 345 7778899' },
            bearer(t3),
          )
        ).status,
        200,
        'profile saved',
      );
      ok(
        (await mine()).some((item) => item.id === o3.id),
        'added once the phone matches',
      );
      const bad = await api.call(
        'PUT',
        '/account/profile',
        { name: later.name, phone: '030000000000000000' },
        bearer(t3),
      );
      eq(bad.status, 400, 'an 18-digit phone is refused');
    },
  );
  await step(
    page,
    'signing up with the same email AND phone adds the earlier guest orders; an email alone does not',
    async () => {
      const target = { name: 'Same Both', email: `both.${RUN}@example.com`, phone: '0333 1112233' };
      const o1 = await guestOrder({ ...target, phone: '+92 333 1112233' });
      const t1 = await signUp(target);
      ok(
        (await api.call('GET', '/orders/mine', undefined, bearer(t1))).json.items.some(
          (item) => item.id === o1.id,
        ),
        'order joined the account',
      );
      // a guest order placed AFTER the account exists joins at the next login
      const o4 = await guestOrder({ ...target, phone: '0333 1112233' });
      const login = await api.call('POST', '/auth/login', {
        email: target.email,
        password: 'Passw0rd!x',
      });
      ok(
        (
          await api.call('GET', '/orders/mine', undefined, bearer(login.json.token))
        ).json.items.some((item) => item.id === o4.id),
        'a later guest order joined at login',
      );
      const source = {
        name: 'Email Only',
        email: `only.${RUN}@example.com`,
        phone: '0344 5556677',
      };
      const o2 = await guestOrder({ ...source, phone: '0344 0000000' });
      const t2 = await signUp(source);
      ok(
        !(await api.call('GET', '/orders/mine', undefined, bearer(t2))).json.items.some(
          (item) => item.id === o2.id,
        ),
        'a different phone: not added',
      );
      // …but it can be added by number and phone
      eq(
        (
          await api.call(
            'POST',
            '/account/orders/claim',
            { number: o2.order_number, phone: '0344 1111111' },
            bearer(t2),
          )
        ).status,
        404,
        'claim with the wrong phone',
      );
      eq(
        (
          await api.call(
            'POST',
            '/account/orders/claim',
            { number: o2.order_number, phone: '0344 0000000' },
            bearer(t2),
          )
        ).status,
        200,
        'claim',
      );
      ok(
        (await api.call('GET', '/orders/mine', undefined, bearer(t2))).json.items.some(
          (item) => item.id === o2.id,
        ),
        'claimed order is in My orders',
      );
      eq(
        (
          await api.call(
            'POST',
            '/account/orders/claim',
            { number: o2.order_number, phone: '0344 0000000' },
            bearer(t1),
          )
        ).status,
        404,
        'an order that belongs to someone else cannot be claimed',
      );
    },
  );
  await step(page, 'a signed-in customer adds a guest order from My orders', async () => {
    const o3 = await guestOrder({
      name: shopper.name,
      email: `other.${RUN}@example.com`,
      phone: '0355 7778899',
    });
    await shopperLogin(page);
    await go(page, '/shopper');
    await accountTab(page, 'orders');
    await page.getByRole('button', { name: 'Add an order' }).click();
    await fill(page, 'Order number', o3.order_number);
    await fill(page, 'Phone used at checkout', '0355 7778899');
    await page.getByRole('button', { name: 'Add order' }).click();
    await page.getByText('Order added to your account').first().waitFor({ timeout: 8000 });
    await page.locator('.ocard', { hasText: o3.order_number }).waitFor({ timeout: 8000 });
  });
  await step(page, 'guessing order numbers is stopped after a few wrong tries', async () => {
    let stopped = 0;
    for (let index = 0; index < 20 && !stopped; index++) {
      const currentTrack = await track(`ML-111111-${1000 + index}`, '0300 1111111', '203.0.113.77');
      if (currentTrack.status === 429) stopped = index + 1;
    }
    ok(stopped > 5 && stopped <= 17, `blocked after ${stopped} tries`);
    eq(
      (await track(ord.order_number, object.phone, '203.0.113.77')).status,
      429,
      'even the right phone waits',
    );
  });
});
