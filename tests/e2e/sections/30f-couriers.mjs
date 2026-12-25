import { BASE, adminLogin, api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// Couriers: the admin picks which of PostEx / TCS / Leopards to use, books parcels, follows them, and handles failed deliveries,
// returns of cash-on-delivery parcels, and the cash couriers owe. Runs on the built-in practice courier (nothing leaves the shop).
section('couriers', async (page) => {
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
  const vid = full.variants[0].id;
  const stock = async () =>
    (await api.call('GET', `/admin/products/${full.id}`)).json.product.variants.find(
      (variant) => variant.id === vid,
    ).stock;
  const phone = `0301${String(Math.floor(Math.random() * 9000000) + 1000000)}`;
  const place = async (extra = {}) => {
    const response = await api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Courier Customer', email: 'courier@example.com', phone },
        shipping: { address: '12 Canal Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId: vid, qty: 1 }],
        ...extra,
      },
      { auth: false },
    );
    ok(response.status === 201, `order: ${response.status} ${JSON.stringify(response.json)}`);
    return response.json.order;
  };
  const adminOrder = async (id) => (await api.call('GET', `/admin/orders/${id}`)).json;
  const ship = (id, body) => api.call('POST', `/admin/orders/${id}/ship`, body);
  const advance = (sid, status) =>
    api.call('POST', `/admin/couriers/shipments/${sid}/advance`, { status });
  const confirm = (id) => api.call('PATCH', `/admin/orders/${id}/status`, { status: 'confirmed' });

  await step(
    page,
    'the admin sets up only the couriers they use, and keys are never sent back',
    async () => {
      const live = await api.call('PUT', '/admin/couriers/leopards', {
        enabled: true,
        mode: 'live',
        credentials: { api_key: 'abc' },
      });
      eq(live.status, 400, 'live without every key');
      ok(/API password/.test(live.json.error || live.json.message || ''), 'says what is missing');
      const response = await api.call('PUT', '/admin/couriers/postex', {
        enabled: true,
        mode: 'live',
        credentials: { token: 'SECRET-TOKEN-123' },
        settings: { pickup_code: '001' },
      });
      eq(response.status, 200, 'postex saved');
      ok(
        !JSON.stringify(response.json).includes('SECRET-TOKEN-123'),
        'the save answer never repeats the key',
      );
      const object = await api.call('GET', '/admin/couriers');
      ok(
        !JSON.stringify(object.json).includes('SECRET-TOKEN-123'),
        'the overview never shows the key',
      );
      const px = object.json.accounts.find((account) => account.id === 'postex');
      eq(px.fields[0].set, true, 'it says the key is set');
      eq(px.settings[0].value, '001', 'ordinary settings come back');
      // keep the saved key, move to practice mode, turn on TCS in practice mode too
      eq(
        (
          await api.call('PUT', '/admin/couriers/postex', {
            mode: 'mock',
            credentials: { token: '' },
          })
        ).status,
        200,
        'practice',
      );
      const again = (await api.call('GET', '/admin/couriers')).json.accounts.find(
        (account) => account.id === 'postex',
      );
      eq(again.fields[0].set, true, 'an empty box keeps the saved key');
      eq(
        (
          await api.call('PUT', '/admin/couriers/tcs', {
            enabled: true,
            mode: 'mock',
            is_default: true,
          })
        ).status,
        200,
        'tcs',
      );
      eq((await api.call('POST', '/admin/couriers/postex/test')).json.ok, true, 'test connection');
      // the demo activity (an earlier section) turns all three on in Practice mode: this section starts with Leopards off
      await api.call('PUT', '/admin/couriers/leopards', { enabled: false });
    },
  );

  await step(page, 'only the couriers that are turned on can be booked', async () => {
    const av = (await api.call('GET', '/admin/couriers/available')).json.couriers;
    eq(
      av
        .map((item) => item.id)
        .sort()
        .join(','),
      'postex,tcs',
      'two on, Leopards off',
    );
    eq(av.find((item) => item.is_default)?.id, 'tcs', 'the default one');
    const currentPlace = await place();
    await confirm(currentPlace.id);
    const currentShip = await ship(currentPlace.id, { courier: 'leopards' });
    eq(currentShip.status, 400, 'a courier that is off is refused');
    eq((await ship(currentPlace.id, { courier: 'nobody' })).status, 404, 'unknown courier');
  });

  let cod;
  let codShip;
  let returned;
  await step(
    page,
    'booking a cash order ships it with the tracking number and the cash to collect',
    async () => {
      const before = await stock();
      cod = await place();
      eq(await stock(), before - 1, 'the order took the stock');
      await confirm(cod.id);
      const currentShip = await ship(cod.id, { courier: 'postex', grams: 700, note: 'Call first' });
      eq(currentShip.status, 201, JSON.stringify(currentShip.json).slice(0, 200));
      codShip = currentShip.json.shipment;
      eq(currentShip.json.order.status, 'shipped', 'the order is shipped');
      eq(currentShip.json.order.tracking.carrier, 'PostEx', 'courier name on the order');
      eq(
        currentShip.json.order.tracking.tracking_number,
        codShip.tracking_number,
        'the same number',
      );
      eq(codShip.cod_amount, cod.total, 'the courier collects the whole total');
      eq(codShip.cod_status, 'pending', 'cash is pending');
      eq(codShip.weight_grams, 700, 'weight kept');
      eq((await ship(cod.id, { courier: 'postex' })).status, 409, 'cannot book twice');
    },
  );

  await step(page, 'the order shows the parcel in the admin', async () => {
    await adminLogin(page);
    await go(page, '/admin/orders');
    await page.getByText(cod.order_number).first().click();
    const panel = page.locator('[data-testid=courier-panel]');
    await panel.waitFor();
    ok(
      (await panel.locator('[data-testid=ship-tracking]').textContent()).trim() ===
        codShip.tracking_number,
      'tracking number shown',
    );
    ok(
      /Booked/.test(await panel.locator('[data-testid=ship-status]').textContent()),
      'status shown',
    );
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-courier-order.png', fullPage: true });
    await page.keyboard.press('Escape');
  });

  await step(
    page,
    'a delivered parcel closes the order and the cash waits for the courier to pay',
    async () => {
      eq((await advance(codShip.id, 'Out for delivery')).status, 200, 'out for delivery');
      eq((await adminOrder(cod.id)).order.status, 'shipped', 'still shipped');
      eq((await advance(codShip.id, 'Delivered')).status, 200, 'delivered');
      const { order } = await adminOrder(cod.id);
      eq(order.status, 'delivered', 'the order is delivered');
      eq(order.payment.status, 'paid', 'the cash counts as paid');
      eq(order.payment.via, 'cod', 'paid through the courier');
      eq(order.shipments[0].cod_status, 'collected', 'cash collected');
      const cash = (await api.call('GET', '/admin/couriers/cod')).json;
      const mine = cash.items.find((item) => item.id === codShip.id);
      ok(mine, 'the parcel is in the cash list');
      ok(
        cash.per.find((item) => item.courier === 'postex')?.amount >= cod.total,
        'the courier owes the cash',
      );
      eq(
        (await api.call('POST', '/admin/couriers/cod/settle', { ids: [codShip.id] })).json.settled,
        1,
        'settled',
      );
      const after = (await api.call('GET', '/admin/couriers/cod')).json;
      ok(!after.items.some((item) => item.id === codShip.id), 'no longer owed');
      ok(after.settled.amount >= cod.total, 'counted as paid out');
      eq(
        (await advance(codShip.id, 'Returned to shipper')).status,
        200,
        'a late message is harmless',
      );
      eq(
        (await adminOrder(cod.id)).order.status,
        'delivered',
        'a delivered parcel stays delivered',
      );
    },
  );

  let back;
  let backShip;
  let backStock;
  await step(
    page,
    'a failed delivery is counted, then the parcel comes back and is restocked',
    async () => {
      backStock = await stock();
      back = await place();
      await confirm(back.id);
      backShip = (await ship(back.id, { courier: 'tcs' })).json.shipment;
      eq(backShip.courier, 'tcs', 'booked with TCS');
      ok(/^MK/.test(backShip.tracking_number), 'practice tracking number');
      eq(
        (await advance(backShip.id, 'Delivery attempt failed: customer not available')).status,
        200,
        'failed',
      );
      let shipment = (await adminOrder(back.id)).order.shipments[0];
      eq(shipment.status, 'delivery_failed', 'failed delivery shown');
      eq(shipment.attempts, 1, 'one failed attempt');
      eq((await adminOrder(back.id)).order.status, 'shipped', 'the order stays shipped');
      eq((await advance(backShip.id, 'Return in process')).status, 200, 'return starts');
      shipment = (await adminOrder(back.id)).order.shipments[0];
      eq(shipment.rto_state, 'coming_back', 'coming back');
      eq(shipment.cod_status, 'not_collected', 'no cash taken');
      eq((await advance(backShip.id, 'Returned to shipper')).status, 200, 'back at the shop');
      shipment = (await adminOrder(back.id)).order.shipments[0];
      eq(shipment.rto_state, 'back_at_courier', 'waiting for the shop to receive it');
      eq(await stock(), backStock - 1, 'stock is not back until the parcel is in hand');
      const { order } = await adminOrder(back.id);
      ok(order.payment.status !== 'paid', 'a returned cash order was never paid');
      const { counts } = (await api.call('GET', '/admin/couriers')).json;
      ok(counts.returns >= 1, 'it shows in the returns count');
      const done = await api.call(
        'POST',
        `/admin/couriers/shipments/${backShip.id}/receive-return`,
      );
      eq(done.status, 200, JSON.stringify(done.json).slice(0, 200));
      eq(done.json.order.status, 'cancelled', 'the order is closed');
      eq(done.json.order.shipments[0].rto_state, 'received', 'marked received');
      eq(await stock(), backStock, 'stock is back');
      eq(
        (await api.call('POST', `/admin/couriers/shipments/${backShip.id}/receive-return`)).status,
        400,
        'only once',
      );
    },
  );

  await step(page, 'the admin is warned about a phone that had parcels come back', async () => {
    const next = await place();
    eq((await adminOrder(next.id)).customer_rto, 1, 'one earlier returned parcel for this phone');
    const other = await place({
      customer: { name: 'Someone', email: 'x@example.com', phone: '03009990001' },
    });
    eq((await adminOrder(other.id)).customer_rto, 0, 'a different phone has none');
    await confirm(next.id);
    await api.call('PATCH', `/admin/orders/${next.id}/status`, { status: 'cancelled' });
    await api.call('PATCH', `/admin/orders/${other.id}/status`, { status: 'cancelled' });
  });

  await step(page, 'a booking can be cancelled and booked again', async () => {
    const currentPlace = await place();
    await confirm(currentPlace.id);
    const first = (await ship(currentPlace.id, { courier: 'tcs' })).json.shipment;
    const response = await api.call('POST', `/admin/couriers/shipments/${first.id}/cancel`);
    eq(response.status, 200, JSON.stringify(response.json).slice(0, 200));
    eq(response.json.order.status, 'confirmed', 'back to confirmed');
    ok(!response.json.order.tracking, 'tracking removed');
    const second = (await ship(currentPlace.id, { courier: 'postex' })).json.shipment;
    ok(second.tracking_number !== first.tracking_number, 'a new parcel number');
    const list = (await adminOrder(currentPlace.id)).order.shipments;
    eq(list.length, 2, 'both bookings are kept');
    eq(list.filter((item) => item.status === 'cancelled').length, 1, 'one is cancelled');
    await api.call('POST', `/admin/couriers/shipments/${second.id}/cancel`);
    await api.call('PATCH', `/admin/orders/${currentPlace.id}/status`, { status: 'cancelled' });
  });

  await step(page, 'the shopper sees the parcel, and no courier secrets', async () => {
    const currentPlace = await place();
    await confirm(currentPlace.id);
    const { shipment } = (await ship(currentPlace.id, { courier: 'postex' })).json;
    await advance(shipment.id, 'Delivery attempt failed: customer not available');
    const response = await api.call(
      'POST',
      '/orders/track',
      { number: currentPlace.order_number, phone },
      { auth: false },
    );
    eq(response.status, 200, 'tracked');
    eq(
      response.json.order.shipments[0].status,
      'delivery_failed',
      'the shopper sees the parcel state',
    );
    ok(!JSON.stringify(response.json).includes('credentials'), 'no secrets');
    await go(page, `/track?number=${encodeURIComponent(currentPlace.order_number)}`);
    await page.locator('input[type=tel]').fill(phone);
    await page.getByRole('button', { name: /Find my order/ }).click();
    await page.locator('[data-testid=shopper-parcel]').waitFor();
    ok(
      /could not reach you/.test(await page.locator('[data-testid=shopper-parcel]').textContent()),
      'asks to keep the phone on',
    );
    await advance(shipment.id, 'Returned to shipper'); // left waiting: the Returns tab below receives it
    returned = currentPlace;
  });

  await step(page, 'the Couriers page lists parcels, returns, cash and setup', async () => {
    await adminLogin(page);
    await go(page, '/admin/couriers');
    await page.locator('[data-testid=parcel-row]').first().waitFor();
    ok((await page.locator('[data-testid=parcel-row]').count()) >= 3, 'parcels are listed');
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-couriers-parcels.png', fullPage: true });
    await page.locator('[data-testid=parcel-search]').fill(codShip.tracking_number);
    await page.waitForFunction(
      () => document.querySelectorAll('[data-testid=parcel-row]').length === 1,
    );
    await go(page, '/admin/couriers?tab=returns');
    await page.locator('[data-testid=parcel-row]').first().waitFor();
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-couriers-returns.png', fullPage: true });
    await page.locator('[data-testid=parcel-row]', { hasText: returned.order_number }).click();
    await page.locator('[data-testid=ship-received]').click();
    await page.getByRole('button', { name: 'Yes, restock it' }).click();
    await page.waitForFunction(() => /came back and was restocked/.test(document.body.innerText));
    eq((await adminOrder(returned.id)).order.status, 'cancelled', 'received from the Returns tab');
    await page.keyboard.press('Escape');
    await go(page, '/admin/couriers?tab=cash');
    await page.locator('[data-testid=cash-tab]').waitFor();
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-couriers-cash.png', fullPage: true });
    await go(page, '/admin/couriers?tab=setup');
    for (const id of ['postex', 'tcs', 'leopards'])
      await page.locator(`[data-testid=courier-${id}]`).waitFor();
    await page.locator('[data-testid=courier-setup-leopards]').click();
    await page.locator('[data-testid=courier-field-api_key]').waitFor();
    ok(
      /password/.test(
        await page.locator('[data-testid=courier-field-api_password]').getAttribute('type'),
      ),
      'secret boxes are hidden',
    );
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-couriers-setup.png', fullPage: true });
    await page.keyboard.press('Escape');
  });

  await step(page, 'confirmed orders can be booked in one go', async () => {
    const currentPlace = await place();
    const value = await place();
    await confirm(currentPlace.id);
    await confirm(value.id);
    await go(page, '/admin/couriers');
    await page.locator('[data-testid=bulk-open]').click();
    await page.locator('[data-testid=bulk-count]').waitFor();
    ok(
      /ready to be booked/.test(await page.locator('[data-testid=bulk-count]').textContent()),
      'orders are ready',
    );
    await page.locator('[data-testid=bulk-run]').click();
    await page.locator('[data-testid=bulk-result]').waitFor();
    for (const item of [currentPlace, value]) {
      const full = (await adminOrder(item.id)).order;
      eq(full.status, 'shipped', 'shipped');
      eq(full.shipments.length, 1, 'booked');
    }
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-couriers-bulk.png', fullPage: true });
    await page.keyboard.press('Escape');
  });
  void BASE;
});
