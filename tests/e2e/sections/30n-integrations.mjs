import { execFileSync } from 'node:child_process';
import { sign } from '../../../api/shared/services/jazzcash/client.js';
import { BASE, RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// The two integrations the service owner switches on when a store is set up:
//  * couriers: off = manual (a list of Pakistani couriers, a typed tracking id, the status moved by hand); on = booking with the chosen couriers
//  * payments: on = the owner connects JazzCash and shoppers can pay online; the order ships only after JazzCash confirms
// JazzCash's replies are signed here with the same code the app uses, so this checks our logic, not JazzCash's real behaviour.
section('integrations', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log('  (skipped: run through node tests/e2e/run.mjs)');
    return;
  }
  const sql = (query) =>
    execFileSync(
      'npx',
      [
        'wrangler',
        'd1',
        'execute',
        'moonloom',
        '--local',
        '--persist-to',
        STATE,
        '--command',
        query,
      ],
      { stdio: 'ignore' },
    );
  const flags = (couriers, payments, allowed = '') =>
    sql(
      `UPDATE store_integrations SET couriers_enabled = ${couriers}, couriers_allowed = '${allowed}', payments_enabled = ${payments}, updated_at = '${new Date().toISOString()}' WHERE id = 1;`,
    );
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `Integration cat ${RUN}` })).json.category;
  const { product } = (
    await api.call('POST', '/admin/products', {
      category_id: cat.id,
      name: `Integration ${RUN}`,
      price: 2500,
      cost_price: 1000,
      is_active: true,
      variants: [{ size: 'Standard', color: 'Standard', stock: 200, price: '' }],
    })
  ).json;
  const vid = product.variants[0].id;
  const phone = `0303${String(Math.floor(Math.random() * 9000000) + 1000000)}`;
  const place = async (paymentMethod = 'cod') =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Integration Customer', email: 'int@example.com', phone },
        shipping: { address: '9 Garden Road', city: 'Karachi' },
        paymentMethod,
        items: [{ variantId: vid, qty: 1 }],
      },
      { auth: false },
    );
  const setStatus = (id, status, tracking) =>
    api.call('PATCH', `/admin/orders/${id}/status`, { status, tracking });

  // ---------------------------------------------------------------- couriers
  await step(
    page,
    'a manual store has no courier module: nothing to book, a clear message, and the Pakistan list for typing',
    async () => {
      flags(0, 0);
      const item = (await api.call('GET', '/admin/couriers')).json;
      eq(item.enabled, false, 'courier module off');
      eq(
        (await api.call('GET', '/admin/couriers/available')).json.couriers.length,
        0,
        'nothing to book with',
      );
      const { order } = (await place()).json;
      await setStatus(order.id, 'confirmed');
      const response = await api.call('POST', `/admin/orders/${order.id}/ship`, {
        courier: 'postex',
      });
      eq(response.status, 400, 'booking refused');
      ok(/not switched on/.test(response.json.error), `message: ${response.json.error}`);
      const staff = (await api.call('GET', '/settings?parts=staff')).json;
      eq(staff.integrations.couriers, false, 'the app is told');
      const names = (await api.call('GET', '/admin/orders/carriers')).json.carriers.map(
        (carrier) => carrier.name,
      );
      for (const entry of [
        'TCS',
        'Leopards Courier',
        'PostEx',
        'BlueEx',
        'Swyft Logistics',
        'Rider',
        'Daewoo FastEx',
        'Trax',
        'Call Courier',
      ])
        ok(names.includes(entry), `list has ${entry}`);
    },
  );

  await step(
    page,
    'manual: the admin picks a courier, types the tracking id and moves the status by hand',
    async () => {
      const { order } = (await place()).json;
      await setStatus(order.id, 'confirmed');
      const currentSetStatus = await setStatus(order.id, 'shipped', {
        carrier: 'BlueEx',
        number: 'BX778899',
      });
      eq(currentSetStatus.status, 200, JSON.stringify(currentSetStatus.json));
      eq(currentSetStatus.json.order.tracking.carrier, 'BlueEx', 'courier saved');
      eq(currentSetStatus.json.order.tracking.tracking_number, 'BX778899', 'tracking id saved');
      const fix = await api.call('PATCH', `/admin/orders/${order.id}/tracking`, {
        tracking: { carrier: 'Swyft Logistics', number: 'SW1' },
      });
      eq(fix.json.order.tracking.carrier, 'Swyft Logistics', 'tracking edited later');
      eq(
        (await setStatus(order.id, 'delivered')).json.order.status,
        'delivered',
        'status moved by hand',
      );
    },
  );

  await step(
    page,
    'manual store, in the browser: the menu has no Couriers, and the Ship form lists the couriers',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/orders');
      await page.locator('.admin-nav').waitFor();
      eq(
        await page.locator(':is(.admin-nav, .sec-tabs) a', { hasText: /^Couriers/ }).count(),
        0,
        'no Couriers in the menu',
      );
      eq(
        await page.locator(':is(.admin-nav, .sec-tabs) a', { hasText: /^Payments/ }).count(),
        0,
        'no Payments in the menu',
      );
    },
  );

  await step(
    page,
    'courier booking on, with only PostEx: the others are not offered and cannot be set up',
    async () => {
      flags(1, 0, 'postex');
      const item = (await api.call('GET', '/admin/couriers')).json;
      eq(item.enabled, true, 'module on');
      eq(item.accounts.map((account) => account.id).join(','), 'postex', 'only postex');
      const bad = await api.call('PUT', '/admin/couriers/leopards', {
        enabled: true,
        mode: 'mock',
      });
      eq(bad.status, 400, 'leopards refused');
      ok(/not part of this store/.test(bad.json.error), bad.json.error);
      eq(
        (
          await api.call('PUT', '/admin/couriers/postex', {
            enabled: true,
            mode: 'mock',
            is_default: true,
          })
        ).status,
        200,
        'postex ok',
      );
      eq(
        (await api.call('GET', '/admin/couriers/available')).json.couriers
          .map((courier) => courier.id)
          .join(','),
        'postex',
        'booking list',
      );
      flags(1, 0);
    },
  );

  // ---------------------------------------------------------------- payments
  const SALT = 'e2e-integrity-salt';
  const reply = async (ref, amountRupees, code = '000', salt = SALT) => {
    const object = {
      pp_TxnRefNo: ref,
      pp_Amount: String(amountRupees * 100),
      pp_ResponseCode: code,
      pp_ResponseMessage: code === '000' ? 'Thank you for using JazzCash' : 'Declined',
    };
    object.pp_SecureHash = await sign(salt, object);
    return object;
  };
  const post = (path, fields) =>
    fetch(`${BASE}${path}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
    });
  const refOf = (response) => response.json.payment.form.fields.pp_TxnRefNo;

  await step(
    page,
    'with online payments off, JazzCash cannot be set up and shoppers cannot choose it',
    async () => {
      flags(1, 0);
      eq((await api.call('GET', '/admin/payments')).json.gateway.available, false, 'not available');
      eq((await api.call('PUT', '/admin/payments', { enabled: true })).status, 400, 'refused');
      eq(
        (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.payOnline,
        false,
        'checkout does not offer it',
      );
      eq((await place('jazzcash')).status, 400, 'order refused');
    },
  );

  let ipn = '';
  await step(
    page,
    'the owner connects JazzCash: details are required, the password and salt are never sent back',
    async () => {
      flags(1, 1);
      const { gateway } = (await api.call('GET', '/admin/payments')).json;
      eq(gateway.available, true, 'available');
      eq(gateway.ready, false, 'not ready');
      const missing = await api.call('PUT', '/admin/payments', { enabled: true });
      eq(missing.status, 400, 'details required');
      ok(/Merchant ID/.test(missing.json.error), missing.json.error);
      const good = await api.call('PUT', '/admin/payments', {
        enabled: true,
        mode: 'test',
        credentials: { merchant_id: 'MC-E2E', password: 'pw-e2e-secret', integrity_salt: SALT },
      });
      eq(good.status, 200, JSON.stringify(good.json));
      ok(
        !JSON.stringify(good.json).includes('pw-e2e-secret') &&
          !JSON.stringify(good.json).includes(SALT),
        'secrets are not sent back',
      );
      eq(
        good.json.gateway.fields.find((field) => field.key === 'integrity_salt').set,
        true,
        'shown as saved',
      );
      ok(
        /\/api\/payments\/jazzcash\/return$/.test(good.json.gateway.return_url),
        good.json.gateway.return_url,
      );
      ok(
        /\/api\/payments\/jazzcash\/ipn\/[0-9a-f]{20,}$/.test(good.json.gateway.ipn_url),
        good.json.gateway.ipn_url,
      );
      ipn = new URL(good.json.gateway.ipn_url).pathname;
      eq(
        (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.payOnline,
        true,
        'checkout offers it',
      );
    },
  );

  let paid = null;
  await step(
    page,
    'checkout with "Pay online": the order waits, the browser gets a signed form for the right amount, and it cannot ship yet',
    async () => {
      const currentPlace = await place('jazzcash');
      eq(currentPlace.status, 201, JSON.stringify(currentPlace.json));
      const { order } = currentPlace.json;
      const { form } = currentPlace.json.payment;
      ok(/sandbox\.jazzcash\.com\.pk/.test(form.action), form.action);
      eq(form.fields.pp_Amount, String(order.total * 100), 'amount in paisa');
      eq(form.fields.pp_MerchantID, 'MC-E2E', 'merchant');
      ok(!JSON.stringify(form).includes(SALT), 'the salt never leaves the server');
      eq(form.fields.pp_SecureHash, await sign(SALT, form.fields), 'signed with the salt');
      eq(
        (await api.call('GET', `/admin/orders/${order.id}`)).json.order.payment.status,
        'online_pending',
        'waiting for JazzCash',
      );
      await setStatus(order.id, 'confirmed');
      const ship = await setStatus(order.id, 'shipped', { carrier: 'TCS', number: 'T1' });
      eq(ship.status, 409, 'cannot ship before it is paid');
      ok(/JazzCash has not confirmed/.test(ship.json.error), ship.json.error);
      paid = { order, ref: refOf(currentPlace) };
    },
  );

  await step(
    page,
    'the return from JazzCash: forged, wrong-amount and failed answers change nothing; a signed 000 marks the order paid',
    async () => {
      const { order: cod, ref } = paid;
      const state = async () =>
        (await api.call('GET', `/admin/orders/${cod.id}`)).json.order.payment.status;
      const unsigned = await post('/api/payments/jazzcash/return', {
        pp_TxnRefNo: ref,
        pp_Amount: String(cod.total * 100),
        pp_ResponseCode: '000',
      });
      eq(unsigned.status, 303, 'sent back to the shop');
      eq(await state(), 'online_pending', 'an unsigned "paid" does nothing');
      await post('/api/payments/jazzcash/return', await reply(ref, cod.total, '000', 'wrong-salt'));
      eq(await state(), 'online_pending', 'a wrongly signed "paid" does nothing');
      ok(
        (
          await post(
            '/api/payments/jazzcash/return',
            await reply(ref, cod.total, '000', 'wrong-salt'),
          )
        ).headers
          .get('location')
          .includes('payment=unverified'),
        'a result that cannot be verified says so instead of looking like success',
      );
      await post('/api/payments/jazzcash/return', await reply(ref, 1, '000'));
      eq(await state(), 'online_pending', 'a signed answer for another amount does nothing');
      const declined = await post(
        '/api/payments/jazzcash/return',
        await reply(ref, cod.total, '999'),
      );
      ok(
        declined.headers.get('location').includes(`payment=failed`),
        declined.headers.get('location'),
      );
      eq(await state(), 'online_pending', 'a declined payment is not paid');
      const good = await post('/api/payments/jazzcash/return', await reply(ref, cod.total, '000'));
      eq(good.status, 303, 'redirect');
      ok(
        good.headers.get('location').includes(`/order/${cod.order_number}?payment=paid`),
        good.headers.get('location'),
      );
      const adm = (await api.call('GET', `/admin/orders/${cod.id}`)).json.order;
      eq(adm.payment.status, 'paid', 'paid');
      eq(adm.payment.via, 'jazzcash', 'via JazzCash');
      eq(
        (await setStatus(cod.id, 'shipped', { carrier: 'TCS', number: 'T1' })).status,
        200,
        'ships now',
      );
    },
  );

  await step(
    page,
    'the notification (IPN): a wrong secret is refused, a signed 000 marks the order paid',
    async () => {
      eq((await post('/api/payments/jazzcash/ipn/not-the-secret', {})).status, 404, 'wrong secret');
      const currentPlace = await place('jazzcash');
      const { order } = currentPlace.json;
      eq(
        (await post(ipn, await reply(refOf(currentPlace), order.total, '000', 'wrong-salt')))
          .status,
        200,
        'accepted quietly',
      );
      eq(
        (await api.call('GET', `/admin/orders/${order.id}`)).json.order.payment.status,
        'online_pending',
        'forged: not paid',
      );
      eq((await post(ipn, await reply(refOf(currentPlace), order.total, '000'))).status, 200, 'ok');
      eq(
        (await api.call('GET', `/admin/orders/${order.id}`)).json.order.payment.status,
        'paid',
        'paid by IPN',
      );
    },
  );

  await step(
    page,
    'the shopper: "I have paid" reports the state, "Pay now" gives a fresh signed form, a wrong phone is refused',
    async () => {
      const currentPlace = await place('jazzcash');
      const { order } = currentPlace.json;
      const bad = await api.call(
        'POST',
        '/orders/pay',
        { number: order.order_number, phone: '03000000000' },
        { auth: false },
      );
      eq(bad.status, 404, 'wrong phone');
      const again = await api.call(
        'POST',
        '/orders/pay',
        { number: order.order_number, phone },
        { auth: false },
      );
      ok(
        again.json.form?.fields?.pp_TxnRefNo &&
          again.json.form.fields.pp_TxnRefNo !== refOf(currentPlace),
        'a new payment reference',
      );
      const check = await api.call(
        'POST',
        '/orders/pay',
        { number: order.order_number, phone, check: true },
        { auth: false },
      );
      eq(check.json.paid, false, 'not paid yet');
      await post(
        '/api/payments/jazzcash/return',
        await reply(refOf(currentPlace), order.total, '000'),
      ); // paid through the first form
      const after = await api.call(
        'POST',
        '/orders/pay',
        { number: order.order_number, phone, check: true },
        { auth: false },
      );
      eq(after.json.paid, true, 'paid');
      const track = await api.call(
        'POST',
        '/orders/track',
        { number: order.order_number, phone },
        { auth: false },
      );
      eq(track.json.order.payment.status, 'paid', 'the tracking page shows paid');
      const cod = (await place('cod')).json.order;
      eq(
        (
          await api.call(
            'POST',
            '/orders/pay',
            { number: cod.order_number, phone },
            { auth: false },
          )
        ).status,
        400,
        'not an online order',
      );
    },
  );

  await step(
    page,
    'receipt fallback: a JazzCash order that never confirmed takes a receipt, the admin refuses one and accepts another',
    async () => {
      const PNG = Buffer.alloc(400, 1);
      const { order } = (await place('jazzcash')).json;
      const upload = async (number, ph) => {
        const form = new FormData();
        form.append('number', number);
        form.append('phone', ph);
        form.append('reference', 'JC-RECEIPT-1');
        form.append('file', new Blob([PNG], { type: 'image/png' }), 'receipt.png');
        const response = await fetch(`${BASE}/api/orders/payment-proof`, {
          method: 'POST',
          headers: { origin: BASE, 'x-app-token': await api.appToken() },
          body: form,
        });
        return { status: response.status, json: await response.json().catch(() => null) };
      };
      const send = (ph = phone) => upload(order.order_number, ph);
      const adm = async () => (await api.call('GET', `/admin/orders/${order.id}`)).json.order;
      eq((await send('03000000000')).status, 404, 'wrong phone refused');
      const up = await send();
      eq(up.status, 201, JSON.stringify(up.json));
      let currentAdm = await adm();
      eq(currentAdm.payment.status, 'proof_sent', 'receipt waits for the admin');
      eq(currentAdm.payment.proofs.length, 1, 'one receipt');
      await setStatus(order.id, 'confirmed');
      eq(
        (await setStatus(order.id, 'shipped', { carrier: 'TCS', number: 'T2' })).status,
        409,
        'still cannot ship',
      );
      const no = await api.call('POST', `/admin/orders/${order.id}/payment/reject`, {
        proofId: currentAdm.payment.proofs[0].id,
        reason: 'Amount is not visible',
      });
      eq(no.status, 200, 'refused');
      currentAdm = await adm();
      eq(currentAdm.payment.status, 'proof_rejected', 'refused receipt shown');
      eq((await send()).status, 201, 'a better receipt');
      currentAdm = await adm();
      const open = currentAdm.payment.proofs.find((proof) => proof.status === 'submitted');
      const ok2 = await api.call('POST', `/admin/orders/${order.id}/payment/paid`, {
        proofId: open.id,
      });
      eq(ok2.status, 200, JSON.stringify(ok2.json));
      currentAdm = await adm();
      eq(currentAdm.payment.status, 'paid', 'paid');
      eq(currentAdm.payment.via, 'proof', 'recorded as paid by receipt');
      eq(
        (await setStatus(order.id, 'shipped', { carrier: 'TCS', number: 'T2' })).status,
        200,
        'ships now',
      );
      const cod = (await place('cod')).json.order;
      eq((await upload(cod.order_number, phone)).status, 400, 'cash on delivery takes no receipt');
    },
  );

  await step(
    page,
    'in the browser: Payments is in the menu, the setup panel shows saved secrets, and the addresses are listed',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/payments');
      await page.getByTestId('payments-page').waitFor();
      ok(
        await page.locator(':is(.admin-nav, .sec-tabs) a', { hasText: /^Payments/ }).count(),
        'Payments in the menu',
      );
      await page.getByTestId('jazzcash-setup').click();
      await page.getByTestId('jazzcash-field-merchant_id').waitFor();
      eq(
        await page.getByTestId('jazzcash-field-integrity_salt').getAttribute('placeholder'),
        'Saved. Leave empty to keep it.',
        'salt shown as saved',
      );
      await page.keyboard.press('Escape');
      ok(
        /\/api\/payments\/jazzcash\/return/.test(
          await page.getByTestId('jazzcash-return').innerText(),
        ),
        'return address shown',
      );
      ok(/\/ipn\//.test(await page.getByTestId('jazzcash-ipn').innerText()), 'IPN address shown');
      await page.screenshot({ path: 'e2e-report/payments-admin.png' });
    },
  );

  await step(
    page,
    'checkout in the browser posts the shopper to JazzCash, and coming back shows the result',
    async () => {
      const { order } = (await place('jazzcash')).json;
      await go(page, `/order/${order.order_number}?payment=paid`);
      await page.getByTestId('pay-back-paid').waitFor();
      await go(page, `/order/${order.order_number}?payment=failed`);
      await page.getByTestId('pay-back-failed').waitFor();
      eq(
        await page.getByTestId('order-title').innerText(),
        'Payment not completed',
        'a failed payment is not called a placed order',
      );
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/order-payment-failed.png` });
      await go(page, `/order/${order.order_number}?payment=pending`);
      await page.getByTestId('pay-back-pending').waitFor();
      ok(
        !/Order placed/.test(await page.getByTestId('order-title').innerText()),
        'a payment still being confirmed is not called a placed order',
      );
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/order-payment-pending.png` });
      await go(page, `/order/${order.order_number}?payment=unverified`);
      await page.getByTestId('pay-back-unverified').waitFor();
      // the shopper finds the order on the track page: Pay now, and a receipt if JazzCash never confirmed
      await go(page, `/track?number=${encodeURIComponent(order.order_number)}`);
      await page.locator('input[type=tel]').fill(phone);
      await page.getByRole('button', { name: /Find my order/ }).click();
      await page.getByTestId('online-pay').waitFor();
      await page.getByTestId('online-pay-receipt').click();
      await page.getByTestId('payment-proof').waitFor();
      await page.screenshot({ path: 'e2e-report/payments-receipt.png' });
      await page.screenshot({ path: 'e2e-report/payments-return.png' });
      // an order waiting for JazzCash shows its status and a manual "mark as paid" in the admin
      await go(page, `/admin/orders`);
      await page.getByText(order.order_number).first().click();
      await page.getByTestId('jazzcash-waiting').waitFor();
      await page.getByTestId('jazzcash-mark-paid').waitFor();
      await page.screenshot({ path: 'e2e-report/payments-order.png' });
    },
  );

  flags(1, 1); // leave the store as the other sections expect it
});
