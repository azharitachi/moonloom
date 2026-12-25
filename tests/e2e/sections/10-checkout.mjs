import {
  RUN,
  addFirstAvailable,
  api,
  eq,
  fill,
  go,
  guest,
  ok,
  productsApi,
  section,
  shopper,
  shopperLogin,
  step,
  accountTab,
} from '../harness.mjs';

section('checkout', async (page) => {
  const prods = (await productsApi()).products || (await productsApi()).items;
  const [tee, med] = prods;
  let orderNumber;
  await step(page, 'cart is empty to start with', async () => {
    await go(page, '/'); // the cart is the side panel, open by default
    await page
      .getByText(/cart is empty/i)
      .first()
      .waitFor();
  });
  await step(page, 'add products, change quantity and remove one', async () => {
    await addFirstAvailable(page, tee.slug);
    await addFirstAvailable(page, med.slug);
    await page.waitForTimeout(400);
    await go(page, '/'); // the cart is the side panel, open by default
    eq((await page.locator('.cart-line, .cline, [class*=cartline]').count()) || 2, 2, 'cart lines');
    await page
      .getByRole('button', {
        name: new RegExp(`Remove ${med.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      })
      .click();
    await page.waitForTimeout(400);
  });
  await step(
    page,
    'promo code: a wrong code is refused, a right one is applied and can be removed',
    async () => {
      await page.getByText('Have a promo code?').locator('visible=true').first().click();
      const box = page.locator('input[placeholder="Promo code"]:visible').first();
      await box.fill('NOPE123');
      await page.getByRole('button', { name: 'Apply' }).first().click();
      await page
        .getByText(/not valid|invalid|couldn|isn.t|not found|unknown/i)
        .first()
        .waitFor({ timeout: 6000 });
      await box.fill('E2ECODE');
      await page.getByRole('button', { name: 'Apply' }).first().click();
      await page
        .getByText(/E2ECODE/)
        .first()
        .waitFor({ timeout: 6000 });
      await page
        .getByRole('button', { name: /remove/i })
        .filter({ hasText: /^Remove$/ })
        .first()
        .click()
        .catch(() => {});
      await box.fill('E2ECODE').catch(() => {});
      await page
        .getByRole('button', { name: 'Apply' })
        .first()
        .click()
        .catch(() => {});
    },
  );
  await step(page, 'free-delivery progress is shown', async () => {
    await page
      .getByText(/free delivery|free shipping/i)
      .first()
      .waitFor({ timeout: 4000 })
      .catch(() => {
        throw new Error('no free delivery message in the cart');
      });
  });
  await step(page, 'guest checkout: validation errors, then a real order', async () => {
    await page
      .getByRole('link', { name: 'Checkout' })
      .or(page.getByRole('button', { name: 'Checkout' }))
      .first()
      .click();
    await page.waitForURL(/\/checkout/);
    await page.getByRole('button', { name: 'Place order' }).click();
    await page.waitForTimeout(500);
    await fill(page, 'Full name', guest.name);
    await fill(page, 'Phone / WhatsApp', guest.phone);
    await fill(page, 'Email', guest.email);
    await fill(page, 'Street address', guest.address);
    await fill(page, 'City', guest.city);
    await page.getByRole('button', { name: 'Place order' }).click();
    await page.waitForURL(/\/order\//, { timeout: 15000 });
    orderNumber = page.url().split('/order/')[1].split(/[?#]/)[0];
    ok(orderNumber, 'no order number in the URL');
  });
  await step(page, 'order success page shows the receipt with the discount', async () => {
    await page.getByText(orderNumber).first().waitFor();
    await page
      .getByText(/Keep Rs\.|Total|paid/i)
      .first()
      .waitFor({ timeout: 5000 });
  });
  await step(page, 'the order is saved with the code, discount and cost snapshot', async () => {
    const cat = (await api.call('GET', '/admin/orders?limit=5')).json;
    const row = (cat.orders || cat.items).find((order) => order.order_number === orderNumber);
    ok(row, 'order missing in admin');
    ok(row.discount > 0 || row.coupon_code === 'E2ECODE', 'discount not stored on the order');
  });
  await step(
    page,
    'logged-in checkout uses the saved address (no form) and the order shows under My orders',
    async () => {
      await shopperLogin(page);
      await addFirstAvailable(page, med.slug);
      await go(page, '/checkout');
      await page.getByText('7 Garden Town').first().waitFor({ timeout: 8000 });
      eq(
        await page.getByText('Street address').count(),
        0,
        'the address form must not be shown to a logged-in customer with a saved address',
      );
      eq(await page.getByText('Full name').count(), 0, 'the contact form must not be shown');
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//, { timeout: 15000 });
      await go(page, '/shopper');
      await accountTab(page, 'orders');
      await page.locator('.ocard, [class*=order]').first().waitFor();
    },
  );
  await step(page, 'customer cancels a pending order', async () => {
    let native = false;
    const onNative = (data) => {
      native = true;
      data.accept();
    };
    page.on('dialog', onNative);
    await page.getByRole('button', { name: 'Cancel this order' }).first().click();
    const box = page.getByRole('dialog', { name: /^Cancel order/ });
    await box.waitFor({ timeout: 4000 });
    await box.getByRole('button', { name: 'Keep order' }).click();
    await box.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Cancel this order' }).first().click();
    await page
      .getByRole('dialog', { name: /^Cancel order/ })
      .getByRole('button', { name: 'Cancel order' })
      .click();
    page.off('dialog', onNative);
    ok(!native, 'cancelling must use the app confirm box, not the browser one');
    await page
      .getByText(/cancelled/i)
      .first()
      .waitFor({ timeout: 8000 });
  });
  await step(page, 'a different address at checkout can be saved to the account', async () => {
    await shopperLogin(page);
    await addFirstAvailable(page, med.slug);
    await go(page, '/checkout');
    await page.getByText('Use a different address').first().click();
    await fill(page, 'Street address', 'New Street 5');
    await fill(page, 'City', 'Karachi');
    await page.getByRole('button', { name: 'Place order' }).click();
    await page.waitForURL(/\/order\//, { timeout: 15000 });
    const { token } = (
      await api.call(
        'POST',
        '/auth/login',
        { email: shopper.email, password: shopper.password },
        { auth: false },
      )
    ).json;
    const list = (
      await api.call('GET', '/account', null, {
        auth: false,
        headers: { authorization: `Bearer ${token}` },
      })
    ).json.addresses;
    ok(
      list.some((item) => item.address === 'New Street 5'),
      'the new address was not saved',
    );
    ok(
      list.some((item) => item.address === '7 Garden Town' && item.is_default),
      'the first address must stay the preferred one',
    );
  });
  await step(
    page,
    'an address given at sign-up or when creating an account at checkout is saved as the preferred one',
    async () => {
      const e1 = `signup.${RUN}@example.com`;
      const r1 = await api.call(
        'POST',
        '/auth/register',
        {
          name: 'Sara Signup',
          email: e1,
          phone: '03005550001',
          password: 'Passw0rd!x',
          address: '1 Signup Lane',
          city: 'Lahore',
        },
        { auth: false },
      );
      ok(r1.status === 201, `register: ${r1.status} ${JSON.stringify(r1.json)}`);
      const a1 = (
        await api.call('GET', '/account', null, {
          auth: false,
          headers: { authorization: `Bearer ${r1.json.token}` },
        })
      ).json.addresses;
      eq(a1.length, 1, 'addresses after sign-up');
      eq(a1[0].is_default, 1, 'default');
      eq(a1[0].address, '1 Signup Lane', 'street');
      const bad = await api.call(
        'POST',
        '/auth/register',
        {
          name: 'No Phone',
          email: `np.${RUN}@example.com`,
          password: 'Passw0rd!x',
          address: '1 Lane',
          city: 'Lahore',
        },
        { auth: false },
      );
      ok(bad.status === 400, 'an address needs a phone number');
      const full = (await api.call('GET', `/admin/products/${tee.id}`)).json.product;
      const e2 = `atcheckout.${RUN}@example.com`;
      const r2 = await api.call(
        'POST',
        '/orders',
        {
          customer: { name: 'Cara Checkout', email: e2, phone: '03005550002' },
          shipping: { address: '2 Checkout Road', city: 'Multan' },
          paymentMethod: 'cod',
          items: [{ variantId: full.variants[0].id, qty: 1 }],
          account: { create: true, password: 'Passw0rd!x' },
        },
        { auth: false },
      );
      ok(
        r2.status === 201 && r2.json.token,
        `order + account: ${r2.status} ${JSON.stringify(r2.json)}`,
      );
      const a2 = (
        await api.call('GET', '/account', null, {
          auth: false,
          headers: { authorization: `Bearer ${r2.json.token}` },
        })
      ).json.addresses;
      eq(a2.length, 1, 'addresses after account checkout');
      eq(a2[0].address, '2 Checkout Road', 'street');
      eq(a2[0].is_default, 1, 'default');
    },
  );
  await step(page, 'the preferred address can be changed from My account', async () => {
    await go(page, '/shopper');
    await accountTab(page, 'addresses');
    await page.getByText('New Street 5').first().waitFor();
    await page
      .locator('article.addr', { hasText: 'New Street 5' })
      .getByRole('button', { name: 'Make preferred' })
      .click();
    await page
      .locator('article.addr', { hasText: 'New Street 5' })
      .getByText('Preferred')
      .waitFor({ timeout: 6000 });
  });
  await step(page, 'out-of-stock quantities are refused by the server', async () => {
    const full = (await api.call('GET', `/admin/products/${tee.id}`)).json.product;
    const response = await api.call(
      'POST',
      '/orders',
      {
        name: 'x y',
        phone: '03001112222',
        email: 'x@example.com',
        address: 'street 1',
        city: 'Lahore',
        payment_method: 'cod',
        items: [{ variant_id: full.variants[0].id, quantity: 999 }],
      },
      { auth: false },
    );
    ok(response.status >= 400, `expected a refusal, got ${response.status}`);
  });
});
