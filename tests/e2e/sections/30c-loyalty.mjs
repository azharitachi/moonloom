import { execFileSync } from 'node:child_process';
import {
  RUN,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  section,
  shopperLogin,
  step,
} from '../harness.mjs';

// Loyalty points: earned on goods, spent as a discount online and at the till, taken back on cancel and refund, expiry.
section('loyalty', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log('  (skipped: run through node tests/e2e/run.mjs)');
    return;
  }
  const now = () => new Date().toISOString();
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
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: { authorization: `Bearer ${text}` } });
  const uid = () => `loy-${RUN}-${Math.random().toString(36).slice(2, 10)}`;
  const phone = `0345${String(Math.floor(Math.random() * 9000000) + 1000000)}`;
  const spaced = `+92 345 ${phone.slice(4)}`;
  sql(
    `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}');`,
  );
  sql(
    `DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
  );
  let branch;
  let ta;
  let tee;
  let mug;
  let member;
  let shopperTok;
  let S_USED;
  const loy = (match, item, value) => api.call(match, `/admin/loyalty${item}`, value);
  const make = async (name, price) => {
    let cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
    if (!cat)
      cat = (await api.call('POST', '/admin/categories', { name: `Loyalty ${RUN}` })).json.category;
    return (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `${name} ${RUN}`,
        price,
        cost_price: 100,
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock: 0, price: '' }],
      })
    ).json.product;
  };
  const line = (product, query) => ({ variantId: product.variants[0].id, qty: query });
  const sell = (items, extra = {}) =>
    as(ta)('POST', '/pos/sales', {
      clientId: uid(),
      items,
      payments: [{ method: 'cash', amount: 1000000 }],
      customer: { name: 'Loyal Customer', phone },
      ...extra,
    });
  const balance = async () =>
    (await loy('GET', `/members?q=${phone.slice(4)}`)).json.items.find(
      (item) => item.phone === phone,
    )?.balance;
  const history = async () => (await loy('GET', `/members/${member.id}`)).json.history;

  await step(page, 'the rules are checked and saved, and the shop learns them', async () => {
    eq((await loy('GET', '')).json.config.enabled, false, 'off to begin with');
    eq(
      (
        await loy('PUT', '', {
          enabled: true,
          earn_spend: 0,
          redeem_points: 100,
          redeem_value: 50,
          min_redeem: 100,
          max_pct: 50,
          expire_months: 0,
        })
      ).status,
      400,
      'a rate of zero is refused',
    );
    eq(
      (
        await loy('PUT', '', {
          enabled: true,
          earn_spend: 100,
          redeem_points: 100,
          redeem_value: 50,
          min_redeem: 100,
          max_pct: 50,
          expire_months: 0,
        })
      ).status,
      200,
      'saved',
    );
    const text = (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
    eq(text.loyalty?.redeem_value, 50, 'the shop shows the rules');
  });

  await step(page, 'a till sale registers the customer by phone and earns points', async () => {
    const made = await api.call('POST', '/admin/branches', {
      name: `Loyalty outlet ${RUN}`,
      address: '2 Main Road',
      city: 'Lahore',
      phone: '042 111 0001',
      lat: 31.52,
      lng: 74.35,
      delivers: true,
      pickup: true,
      radius_km: 10,
      delivery_fee: 100,
    });
    eq(made.status, 201, JSON.stringify(made.json).slice(0, 300));
    branch = made.json.branch;
    const email = `loy.cashier.${RUN}@example.com`;
    await api.call('POST', '/admin/pos/cashiers', {
      name: 'Loyalty Cashier',
      email,
      password: 'Passw0rd!x',
      branchId: branch.id,
      maxDiscountPct: 10,
      canRefund: true,
    });
    ta = (await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false }))
      .json.token;
    tee = await make('Loyalty Tee', 2000);
    mug = await make('Loyalty Mug', 590);
    await api.call('PUT', `/admin/branches/${branch.id}/stock`, {
      items: [
        { variantId: tee.variants[0].id, stock: 100 },
        { variantId: mug.variants[0].id, stock: 100 },
      ],
    });
    eq((await as(ta)('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');
    const look = await as(ta)('GET', `/pos/loyalty?phone=${encodeURIComponent(phone)}`);
    eq(look.json.member, null, 'not a member yet');
    const currentSell = await sell([line(tee, 1)]);
    eq(currentSell.status, 201, JSON.stringify(currentSell.json).slice(0, 300));
    eq(currentSell.json.receipt.loyalty.earned, 20, 'Rs. 2,000 earns 20 points');
    eq(currentSell.json.receipt.loyalty.balance, 20, 'the balance');
    const again = await as(ta)('GET', `/pos/loyalty?phone=${encodeURIComponent(spaced)}`);
    eq(again.json.member?.balance, 20, 'the same person is found with a different phone format');
    member = (await loy('GET', `/members?q=${phone.slice(4)}`)).json.items[0];
    eq(member.phone, phone, 'saved with the phone number');
    eq(member.has_account, false, 'till only for now');
  });

  await step(page, 'points are used as a discount at the till, within the rules', async () => {
    for (let index = 0; index < 5; index += 1)
      eq((await sell([line(tee, 1)])).status, 201, 'another sale'); // one at a time: quantity promotions from other sections must not apply
    eq(await balance(), 120, '20 + 100 earned');
    const bad = async (points, why) => {
      const response = await sell([line(tee, 1)], { points });
      eq(response.status, 400, `${why}: ${response.json?.error || response.json?.message}`);
    };
    await bad(50, 'fewer than the minimum');
    await bad(500, 'more than the balance');
    const query = await as(ta)('POST', '/pos/quote', {
      items: [line(tee, 1)],
      customer: { name: '', phone },
      points: 100,
    });
    eq(query.json.loyalty.discount, 50, 'quote: 100 points = Rs. 50');
    eq(query.json.total, 1950, 'quote total');
    const currentSell = await sell([line(tee, 1)], { points: 100 });
    eq(currentSell.status, 201, JSON.stringify(currentSell.json).slice(0, 300));
    S_USED = currentSell.json.receipt;
    eq(S_USED.total, 1950, 'the bill is Rs. 50 lower');
    eq(S_USED.loyalty.used, 100, 'points used');
    eq(S_USED.loyalty.earned, 19, 'earned on what was paid: Rs. 1,950');
    eq(S_USED.loyalty.balance, 39, '120 - 100 + 19');
    ok(
      S_USED.discount_note.some((item) => item.name === 'Loyalty points' && item.amount === 50),
      'the receipt says so',
    );
  });

  await step(page, 'points can pay only a share of the bill', async () => {
    eq(
      (await loy('POST', `/members/${member.id}/adjust`, { points: 1000, note: 'Goodwill' }))
        .status,
      200,
      'the owner adds points',
    );
    eq(await balance(), 1039, 'balance now');
    const currentSell = await sell([line(mug, 1)], { points: 1000 });
    eq(currentSell.status, 400, 'Rs. 500 off a Rs. 590 bill is more than 50%');
    const query = await as(ta)('POST', '/pos/quote', {
      items: [line(mug, 1)],
      customer: { name: '', phone },
    });
    eq(query.json.loyalty.max_usable, 590, 'the most usable: Rs. 295 of Rs. 590');
    const ok1 = await sell([line(mug, 1)], { points: 590 });
    eq(ok1.status, 201, 'exactly the share is fine');
    eq(ok1.json.receipt.total, 295, 'half is paid');
    eq(
      (await loy('POST', `/members/${member.id}/adjust`, { points: -99999, note: 'Too many' }))
        .status,
      400,
      'cannot remove more than they have',
    );
    eq(
      (await loy('POST', `/members/${member.id}/adjust`, { points: 5, note: '' })).status,
      400,
      'a reason is needed',
    );
  });

  await step(
    page,
    'a refund takes back the points it earned and returns the points used',
    async () => {
      const before = await balance();
      const it = S_USED.items[0];
      const response = await as(ta)('POST', `/pos/sales/${S_USED.id}/refund`, {
        reason: 'Wrong size',
        method: 'cash',
        items: [{ orderItemId: it.id, qty: it.qty }],
      });
      eq(response.status, 201, JSON.stringify(response.json).slice(0, 300));
      eq(await balance(), before - 19 + 100, 'earned 19 removed, 100 used returned');
      const currentHistory = await history();
      ok(
        currentHistory.some((item) => item.kind === 'undo_earn' && item.points === -19),
        'the history shows it',
      );
      ok(
        currentHistory.some((item) => item.kind === 'undo_redeem' && item.points === 100),
        'and the returned points',
      );
    },
  );

  await step(page, 'a website account with the same phone joins the till points', async () => {
    const email = `loy.shopper.${RUN}@example.com`;
    const reg = await api.call(
      'POST',
      '/auth/register',
      { name: 'Loyal Shopper', email, phone, password: 'Passw0rd!x' },
      { auth: false },
    );
    eq(reg.status, 201, 'registered');
    shopperTok = reg.json.token;
    const mine = await as(shopperTok)('GET', '/account/loyalty');
    eq(mine.json.enabled, true, 'points are on for them');
    eq(mine.json.balance, await balance(), 'the same balance as at the till');
    eq(
      (await loy('GET', `/members?q=${phone.slice(4)}`)).json.items[0].has_account,
      true,
      'linked',
    );
  });

  await step(page, 'online orders earn and spend points; cancelling gives them back', async () => {
    const { branches } = (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
    const order = (extra = {}) =>
      as(shopperTok)('POST', '/orders', {
        customer: { name: 'Loyal Shopper', email: `loy.shopper.${RUN}@example.com`, phone },
        shipping: { address: '5 Lane', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId: tee.variants[0].id, qty: 1 }],
        ...(branches ? { fulfilment: { method: 'pickup', branchId: branch.id } } : {}),
        ...extra,
      });
    const guest = await api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Guest', email: `loy.guest.${RUN}@example.com`, phone: '03111112222' },
        shipping: { address: '5 Lane', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId: tee.variants[0].id, qty: 1 }],
        ...(branches ? { fulfilment: { method: 'pickup', branchId: branch.id } } : {}),
        points: 100,
      },
      { auth: false },
    );
    eq(guest.status, 400, `a guest cannot use points: ${guest.json?.error}`);
    const before = await balance();
    const currentOrder = await order({ points: 200 });
    eq(currentOrder.status, 201, JSON.stringify(currentOrder.json).slice(0, 300));
    eq(currentOrder.json.order.loyalty.used, 200, 'used');
    eq(currentOrder.json.order.loyalty.discount, 100, 'Rs. 100 off');
    eq(currentOrder.json.order.loyalty.earned, 19, 'earned on Rs. 1,900');
    eq(await balance(), before - 200 + 19, 'balance after the order');
    const response = await as(shopperTok)(
      'POST',
      `/account/orders/${currentOrder.json.order.id}/cancel`,
    );
    eq(response.status, 200, JSON.stringify(response.json).slice(0, 200));
    eq(await balance(), before, 'cancelling puts everything back');
    const re = await api.call('PATCH', `/admin/orders/${currentOrder.json.order.id}/status`, {
      status: 'confirmed',
    });
    eq(re.status, 200, 're-opened');
    eq(await balance(), before - 200 + 19, 'and counts again');
  });

  await step(page, 'points expire after the months set without a purchase', async () => {
    const before = await balance();
    ok(before > 0, 'there are points');
    await loy('PUT', '', {
      enabled: true,
      earn_spend: 100,
      redeem_points: 100,
      redeem_value: 50,
      min_redeem: 100,
      max_pct: 50,
      expire_months: 1,
    });
    sql(
      `UPDATE loyalty_members SET last_activity = '2020-01-01T00:00:00.000Z' WHERE phone = '${phone}'`,
    );
    eq((await as(ta)('GET', `/pos/loyalty?phone=${phone}`)).json.member.balance, 0, 'gone');
    ok(
      (await history()).some((item) => item.kind === 'expire' && item.points === -before),
      'in the history',
    );
    await loy('PUT', '', {
      enabled: true,
      earn_spend: 100,
      redeem_points: 100,
      redeem_value: 50,
      min_redeem: 100,
      max_pct: 50,
      expire_months: 0,
    });
  });

  await step(
    page,
    'the till in the browser: the customer is found by phone and points are used',
    async () => {
      eq(
        (
          await loy('POST', `/members/${member.id}/adjust`, {
            points: 800,
            note: 'For the screens',
          })
        ).status,
        200,
        'points to play with',
      );
      await page.context().clearCookies();
      await page.evaluate(() => localStorage.clear()).catch(() => {});
      await go(page, '/login');
      await page.locator('input[type=email]').fill(`loy.cashier.${RUN}@example.com`);
      await page.locator('input[type=password]').fill('Passw0rd!x');
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/pos/, { timeout: 10000 });
      await page.getByTestId('pos').waitFor({ timeout: 8000 });
      const search = page.getByTestId('pos-search');
      await search.fill(`Loyalty Tee ${RUN}`);
      await search.press('Enter');
      await page.getByTestId('cart-line').first().waitFor({ timeout: 5000 });
      await page.getByTestId('open-extras').click();
      await page.getByTestId('customer-phone').fill(spaced);
      await page.getByTestId('till-loyalty').waitFor({ timeout: 6000 });
      ok(
        Number(await page.getByTestId('till-points').innerText()) >= 800,
        'the customer and their points are shown',
      );
      await page.getByTestId('till-points-max').click();
      await page.getByTestId('cart-points').waitFor({ timeout: 6000 });
      await page.screenshot({ path: 'e2e-report/shot-loyalty-till.png' });
      await page.getByRole('button', { name: 'Done' }).click();
      ok(
        /1,?600/.test((await page.getByTestId('cart-total').innerText()) || ''),
        '800 points take Rs. 400 off Rs. 2,000',
      );
      await page.getByTestId('pos-pay').click();
      await page.getByTestId('pay-amount-0').fill('1600');
      await page.getByTestId('pos-confirm-pay').click();
      await page.getByTestId('receipt').first().waitFor({ timeout: 8000 });
      await page.getByTestId('receipt-points').first().waitFor({ timeout: 5000 });
      await page.screenshot({ path: 'e2e-report/shot-loyalty-till-receipt.png' });
    },
  );

  sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;'); // from here on, an online-only store

  await step(page, 'checkout: the customer sees their points and uses them', async () => {
    eq(
      (await loy('POST', `/members/${member.id}/adjust`, { points: 500, note: 'For checkout' }))
        .status,
      200,
      'points to spend',
    );
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear()).catch(() => {});
    await shopperLogin(page, {
      email: `loy.shopper.${RUN}@example.com`,
      password: 'Passw0rd!x',
    });
    await go(page, `/product/${tee.slug}`);
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await go(page, '/checkout');
    await page.getByTestId('loyalty-use').waitFor({ timeout: 8000 });
    await page.getByTestId('loyalty-max').click();
    await page.getByTestId('loyalty-off').waitFor({ timeout: 5000 });
    await page.screenshot({ path: 'e2e-report/shot-loyalty-checkout.png', fullPage: true });
    await fill(page, 'Street address', '9 Points Lane');
    await fill(page, 'City', 'Lahore');
    await page.getByRole('button', { name: 'Place order' }).click();
    await page.waitForURL(/\/order\//, { timeout: 15000 });
    const mine = await as(shopperTok)('GET', '/account/loyalty');
    ok(
      mine.json.history.some((item) => item.kind === 'redeem' && item.points <= -100),
      'the order spent points',
    );
  });

  await step(
    page,
    'the Loyalty page: rules, members, history and tabs in the address',
    async () => {
      await page.context().clearCookies();
      await page.evaluate(() => localStorage.clear()).catch(() => {});
      await adminLogin(page);
      await go(page, '/admin/loyalty');
      await page.getByTestId('loyalty-page').waitFor();
      await page.getByTestId('loy-earn').waitFor();
      await page.screenshot({ path: 'e2e-report/shot-loyalty-rules.png', fullPage: true });
      await page.getByText('Members', { exact: true }).click();
      ok(/[?&]tab=members/.test(page.url()), 'the tab is in the address');
      await page.reload();
      await page.getByText('Loyal Customer').first().waitFor();
      await page.getByText('Loyal Customer').first().click();
      await page.getByTestId('loy-member').waitFor();
      ok((await page.getByTestId('loy-history').innerText()).includes('Earned'), 'history shown');
      await page.screenshot({ path: 'e2e-report/shot-loyalty-member.png' });
    },
  );

  await step(page, 'the customer sees their points in the account', async () => {
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear()).catch(() => {});
    await shopperLogin(page, {
      email: `loy.shopper.${RUN}@example.com`,
      password: 'Passw0rd!x',
    });
    await go(page, '/shopper?tab=points');
    await page.getByTestId('points-tab').waitFor({ timeout: 8000 });
    ok((await page.getByTestId('points-balance').innerText()).trim() !== '', 'the balance shows');
    await page.screenshot({ path: 'e2e-report/shot-loyalty-account.png' });
  });
  sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;'); // the next sections run as an online-only store
});
