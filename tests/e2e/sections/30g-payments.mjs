import { BASE, adminLogin, api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// Bank transfer: the shopper uploads a receipt, the admin looks at it and marks the order paid (or refuses it). Nothing ships before that.
section('payments', async (page) => {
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
  const phone = `0302${String(Math.floor(Math.random() * 9000000) + 1000000)}`;
  const place = async (paymentMethod = 'bank_transfer') => {
    const response = await api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Bank Customer', email: 'bank@example.com', phone },
        shipping: { address: '3 Mall Road', city: 'Lahore' },
        paymentMethod,
        items: [{ variantId: vid, qty: 1 }],
      },
      { auth: false },
    );
    ok(response.status === 201, `order: ${response.status} ${JSON.stringify(response.json)}`);
    return response.json.order;
  };
  // a tiny but real PNG, padded past the 200 byte minimum
  const PNG = Buffer.concat([
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
    Buffer.alloc(400),
  ]);
  const upload = async (
    object,
    { number = object.order_number, ph = phone, type = 'image/png', bytes = PNG, extra = {} } = {},
  ) => {
    const form = new FormData();
    form.append('number', number);
    form.append('phone', ph);
    form.append('file', new Blob([bytes], { type }), 'receipt.png');
    for (const [key, value] of Object.entries(extra)) form.append(key, value);
    const response = await fetch(`${BASE}/api/orders/payment-proof`, {
      method: 'POST',
      headers: { origin: BASE, 'x-app-token': await api.appToken() },
      body: form,
    });
    let json = null;
    try {
      json = await response.json();
    } catch {
      /* empty */
    }
    return { status: response.status, json };
  };
  const adminOrder = async (id) => (await api.call('GET', `/admin/orders/${id}`)).json.order;
  const confirm = (id) => api.call('PATCH', `/admin/orders/${id}/status`, { status: 'confirmed' });
  const track = (object) =>
    api.call('POST', '/orders/track', { number: object.order_number, phone }, { auth: false });

  let currentCod;
  await step(page, 'a bank transfer order starts unpaid and cannot be sent', async () => {
    currentCod = await place();
    eq((await adminOrder(currentCod.id)).payment.status, 'unpaid', 'unpaid');
    await confirm(currentCod.id);
    const response = await api.call('PATCH', `/admin/orders/${currentCod.id}/status`, {
      status: 'shipped',
      tracking: { carrier: 'TCS', number: '123' },
    });
    eq(response.status, 409, 'cannot ship unpaid');
    ok(
      /mark it as paid/.test(response.json.error || response.json.message || ''),
      'says what to do',
    );
    await api.call('PUT', '/admin/couriers/tcs', { enabled: true, mode: 'mock' });
    eq(
      (await api.call('POST', `/admin/orders/${currentCod.id}/ship`, { courier: 'tcs' })).status,
      409,
      'cannot book a courier either',
    );
  });

  await step(page, 'the receipt upload checks who is asking and what they send', async () => {
    eq((await upload(currentCod, { ph: '03000000000' })).status, 404, 'wrong phone');
    eq((await upload(currentCod, { type: 'text/html' })).status, 400, 'not a picture');
    eq((await upload(currentCod, { bytes: Buffer.from('tiny') })).status, 400, 'too small');
    const cod = await place('cod');
    eq((await upload(cod)).status, 400, 'a cash order has nothing to upload');
    await api.call('PATCH', `/admin/orders/${cod.id}/status`, { status: 'cancelled' });
  });

  await step(page, 'a receipt is stored privately and waits for the admin', async () => {
    const currentUpload = await upload(currentCod, {
      extra: { reference: 'TXN-884', amount: String(currentCod.total) },
    });
    eq(currentUpload.status, 201, JSON.stringify(currentUpload.json).slice(0, 200));
    eq(currentUpload.json.order.payment.status, 'proof_sent', 'the shopper sees it was received');
    const adm = await adminOrder(currentCod.id);
    eq(adm.payment.status, 'proof_sent', 'the admin sees a receipt to check');
    const proof = adm.payment.proofs[0];
    eq(proof.reference, 'TXN-884', 'reference kept');
    eq(proof.amount, currentCod.total, 'amount kept');
    ok(!JSON.stringify(adm.payment).includes('proofs/'), 'the storage key is not exposed');
    const file = await fetch(`${BASE}/api/admin/orders/${currentCod.id}/payment/${proof.id}/file`, {
      headers: { authorization: `Bearer ${api.token}`, origin: BASE },
    });
    eq(file.status, 200, 'the admin can open it');
    eq(file.headers.get('content-type'), 'image/png', 'as a picture');
    eq(
      (await fetch(`${BASE}/api/admin/orders/${currentCod.id}/payment/${proof.id}/file`)).status <
        400,
      false,
      'nobody else can',
    );
    const guess = await fetch(`${BASE}/api/media/${'proofs/x.png'}`);
    ok(
      guess.status === 404 || guess.status === 400,
      'the public media route does not serve receipts',
    );
  });

  await step(
    page,
    'a refused receipt gives the shopper the reason and a second chance',
    async () => {
      const proof = (await adminOrder(currentCod.id)).payment.proofs[0];
      eq(
        (
          await api.call('POST', `/admin/orders/${currentCod.id}/payment/reject`, {
            proofId: proof.id,
            reason: '',
          })
        ).status,
        400,
        'a reason is needed',
      );
      const response = await api.call('POST', `/admin/orders/${currentCod.id}/payment/reject`, {
        proofId: proof.id,
        reason: 'The amount is too low',
      });
      eq(response.status, 200, JSON.stringify(response.json).slice(0, 200));
      eq(response.json.order.payment.status, 'proof_rejected', 'refused');
      const { payment } = (await track(currentCod)).json.order;
      eq(payment.status, 'proof_rejected', 'the shopper sees it');
      eq(payment.proofs[0].reject_reason, 'The amount is too low', 'with the reason');
      eq(
        (
          await api.call('POST', `/admin/orders/${currentCod.id}/payment/reject`, {
            proofId: proof.id,
            reason: 'again',
          })
        ).status,
        400,
        'only once',
      );
      eq((await upload(currentCod)).status, 201, 'a new receipt is accepted');
      eq((await adminOrder(currentCod.id)).payment.status, 'proof_sent', 'waiting again');
    },
  );

  await step(page, 'the admin sees the receipt and marks the order paid', async () => {
    await adminLogin(page);
    await go(page, '/admin/orders');
    await page.getByText(currentCod.order_number).first().click();
    const panel = page.locator('[data-testid=payment-panel]');
    await panel.waitFor();
    await panel.locator('[data-testid=proof-image]').first().waitFor();
    ok(
      /Receipt to check/.test(await panel.locator('[data-testid=payment-status]').textContent()),
      'receipt to check',
    );
    await page.waitForTimeout(600); // let the panel finish sliding in
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'e2e-report/shot-payment-proof.png' });
    await panel.locator('[data-testid=proof-accept]').last().click();
    await page.getByRole('button', { name: 'Mark as paid' }).last().click();
    await page.waitForFunction(() =>
      /Paid/.test(document.querySelector('[data-testid=payment-status]')?.textContent || ''),
    );
    const adm = await adminOrder(currentCod.id);
    eq(adm.payment.status, 'paid', 'paid');
    eq(adm.payment.via, 'proof', 'through the receipt');
    eq(adm.payment.amount, currentCod.total, 'the whole total');
    eq(
      adm.payment.proofs.filter((proof) => proof.status === 'accepted').length,
      1,
      'the checked receipt is accepted',
    );
    eq(
      (await api.call('POST', `/admin/orders/${currentCod.id}/payment/paid`, {})).status,
      400,
      'not twice',
    );
    await page.keyboard.press('Escape');
  });

  await step(
    page,
    'once paid, the order can be booked with a courier and paid orders collect no cash',
    async () => {
      const response = await api.call('POST', `/admin/orders/${currentCod.id}/ship`, {
        courier: 'tcs',
      });
      eq(response.status, 201, JSON.stringify(response.json).slice(0, 200));
      eq(response.json.shipment.cod_amount, 0, 'nothing to collect at the door');
      eq(response.json.order.status, 'shipped', 'shipped');
      eq(
        (await api.call('POST', `/admin/orders/${currentCod.id}/payment/undo`)).status,
        400,
        'a sent order cannot be unpaid',
      );
      const { shipment } = response.json;
      await api.call('POST', `/admin/couriers/shipments/${shipment.id}/advance`, {
        status: 'Delivered',
      });
      eq((await adminOrder(currentCod.id)).status, 'delivered', 'delivered');
      eq(
        (await adminOrder(currentCod.id)).payment.via,
        'proof',
        'the payment is still the bank transfer',
      );
    },
  );

  await step(
    page,
    'the admin can mark a transfer paid by hand, and take it back before sending',
    async () => {
      const currentPlace = await place();
      await confirm(currentPlace.id);
      const paid = await api.call('POST', `/admin/orders/${currentPlace.id}/payment/paid`, {
        note: 'Seen in the bank app',
      });
      eq(paid.status, 200, JSON.stringify(paid.json).slice(0, 200));
      eq(paid.json.order.payment.via, 'manual', 'by hand');
      eq(paid.json.order.payment.note, 'Seen in the bank app', 'note kept');
      const undo = await api.call('POST', `/admin/orders/${currentPlace.id}/payment/undo`);
      eq(undo.status, 200, 'taken back');
      eq(undo.json.order.payment.status, 'unpaid', 'unpaid again');
      await api.call('PATCH', `/admin/orders/${currentPlace.id}/status`, { status: 'cancelled' });
      eq(
        (await api.call('POST', `/admin/orders/${currentPlace.id}/payment/paid`, {})).status,
        400,
        'a cancelled order cannot be paid',
      );
    },
  );

  await step(page, 'the shopper uploads a receipt from the track page', async () => {
    const currentPlace = await place();
    await go(page, `/track?number=${encodeURIComponent(currentPlace.order_number)}`);
    await page.locator('input[type=tel]').fill(phone);
    await page.getByRole('button', { name: /Find my order/ }).click();
    await page.locator('[data-testid=payment-proof]').waitFor();
    await page
      .locator('[data-testid=proof-file]')
      .setInputFiles({ name: 'receipt.png', mimeType: 'image/png', buffer: PNG });
    await page.locator('[data-testid=proof-reference]').fill('RAAST-5521');
    await page.waitForTimeout(600); // let the panel finish sliding in
    await page.screenshot({ path: 'e2e-report/shot-payment-upload.png', fullPage: true });
    await page.locator('[data-testid=proof-send]').click();
    await page.locator('[data-testid=proof-waiting]').waitFor();
    const adm = await adminOrder(currentPlace.id);
    eq(adm.payment.status, 'proof_sent', 'the admin has it');
    eq(adm.payment.proofs[0].reference, 'RAAST-5521', 'reference kept');
    await api.call('PATCH', `/admin/orders/${currentPlace.id}/status`, { status: 'cancelled' });
  });

  await step(page, 'the order list shows what needs a payment check', async () => {
    const currentPlace = await place();
    await upload(currentPlace);
    await go(page, '/admin/orders');
    await page
      .locator('[data-testid=row-payment]', { hasText: 'Receipt to check' })
      .first()
      .waitFor();
    await api.call('PATCH', `/admin/orders/${currentPlace.id}/status`, { status: 'cancelled' });
  });
});
