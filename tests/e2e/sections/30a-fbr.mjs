import { execFileSync } from 'node:child_process';
import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// FBR digital invoicing, against the built-in practice FBR (mode "mock"): no token, nothing leaves the test server.
section('fbr', async (page) => {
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
  const now = () => new Date().toISOString();
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: { authorization: `Bearer ${text}` } });
  const fbr = (match, item, value) => api.call(match, `/admin/fbr${item}`, value);
  const uid = () => `fbr-${RUN}-${Math.random().toString(36).slice(2, 10)}`;
  let branch;
  let ta;
  let tee;
  let mug;
  let S1;
  const sell = (items) =>
    as(ta)('POST', '/pos/sales', {
      clientId: uid(),
      items,
      payments: [{ method: 'cash', amount: 100000 }],
    });
  const line = (product, query) => ({ variantId: product.variants[0].id, qty: query });
  const make = async (name, price) => {
    const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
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
  const invoices = async (status) =>
    (await fbr('GET', `/invoices?status=${status}&limit=100`)).json.items;

  await step(page, 'FBR is on in practice mode and the shop knows it', async () => {
    sql(
      `DELETE FROM store_fbr WHERE enabled = 0; UPDATE store_fbr SET enabled = 1, mode = 'mock', mock_down = 0, updated_at = '${now()}';`,
    );
    const object = (await fbr('GET', '')).json;
    eq(object.enabled, true, 'on');
    eq(object.mode, 'mock', 'practice mode');
    ok(object.profiles.length >= 1, 'a business is saved');
    eq((await api.call('GET', '/settings?parts=all')).json.fbr, true, 'shop flag');
  });

  await step(
    page,
    'business details are checked; outlets, tax details and defaults save',
    async () => {
      const object = (await fbr('GET', '')).json;
      const own = object.profiles.find((profile) => profile.is_default);
      const bad = await fbr('PUT', '/business', { ...own, ntn: '12' });
      eq(bad.status, 400, 'a short NTN is refused');
      eq((await fbr('PUT', '/business', { ...own, ntn: '1234567' })).status, 200, 'saved');
      eq(
        (await fbr('PUT', '/settings', { sale_type: 'Goods at standard rate (default)' })).status,
        200,
        'defaults',
      );
      eq((await fbr('GET', '/reference/provinces')).json.items.length > 5, true, 'province list');
      const hs = await fbr('PUT', `/products/${(await make('Tax probe', 500)).id}`, {
        hs_code: 'abc',
      });
      eq(hs.status, 400, 'a bad HS code is refused');
    },
  );

  await step(
    page,
    'a till sale is sent to FBR; the receipt carries the number, outlet and tax',
    async () => {
      branch = (
        await api.call('POST', '/admin/branches', {
          name: `Fbr outlet ${RUN}`,
          address: '1 Main Road',
          city: 'Lahore',
          phone: '042 111 0000',
          lat: 31.52,
          lng: 74.35,
          delivers: true,
          pickup: true,
          radius_km: 10,
          delivery_fee: 100,
        })
      ).json.branch;
      eq((await fbr('PUT', `/branches/${branch.id}`, { pos_id: '7001' })).status, 200, 'POS ID');
      const email = `fbr.cashier.${RUN}@example.com`;
      await api.call('POST', '/admin/pos/cashiers', {
        name: 'Fbr Cashier',
        email,
        password: 'Passw0rd!x',
        branchId: branch.id,
        maxDiscountPct: 10,
        canRefund: true,
      });
      ta = (
        await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false })
      ).json.token;
      tee = await make('Fbr Tee', 2000);
      mug = await make('Fbr Mug', 590);
      await fbr('PUT', `/products/${tee.id}`, {
        hs_code: '6109.1000',
        uom: 'Numbers, pieces, units',
        sale_type: 'Goods at standard rate (default)',
        rate: '18%',
      });
      await api.call('PUT', `/admin/branches/${branch.id}/stock`, {
        items: [
          { variantId: tee.variants[0].id, stock: 50 },
          { variantId: mug.variants[0].id, stock: 50 },
        ],
      });
      eq((await as(ta)('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');
      const currentSell = await sell([line(tee, 2)]);
      eq(currentSell.status, 201, JSON.stringify(currentSell.json).slice(0, 300));
      S1 = currentSell.json.receipt;
      eq(S1.fbr.status, 'posted', 'accepted');
      ok(String(S1.fbr.invoice_number).startsWith('1234567DI'), `number ${S1.fbr.invoice_number}`);
      eq(S1.fbr.pos_id, '7001', 'outlet');
      eq(S1.fbr.mock, true, 'practice invoice is marked');
      const inv = (await invoices('posted')).find(
        (item) => item.invoice_number === S1.fbr.invoice_number,
      );
      ok(inv, 'listed as sent');
      ok(
        Math.abs(inv.tax - Math.round((4000 * 18) / 118)) <= 1,
        `tax ${inv.tax} is 18% inside Rs. 4,000`,
      );
    },
  );

  await step(
    page,
    'FBR down: the sale still completes, waits, and is sent when FBR is back',
    async () => {
      await fbr('PUT', '/settings', { mock_down: true });
      const currentSell = await sell([line(tee, 1)]);
      eq(currentSell.status, 201, 'sale not blocked');
      eq(currentSell.json.receipt.fbr.status, 'pending', 'waiting');
      ok((await invoices('pending')).length >= 1, 'in the waiting list');
      await fbr('PUT', '/settings', { mock_down: false });
      const all = (await fbr('POST', '/retry-all')).json;
      ok(all.posted >= 1, 'sent after FBR came back');
      eq((await invoices('pending')).length, 0, 'nothing left waiting');
      const again = (await as(ta)('GET', `/pos/sales/${currentSell.json.receipt.id}`)).json;
      eq((again.receipt || again).fbr.status, 'posted', 'receipt shows the number now');
    },
  );

  await step(
    page,
    'missing tax details are rejected with a reason, then fixed and sent',
    async () => {
      await fbr('PUT', '/settings', { hs_code: '' });
      const miss = (await fbr('GET', '/missing')).json;
      ok(
        miss.items.some((item) => item.id === mug.id),
        'the mug is listed as missing details',
      );
      const currentSell = await sell([line(mug, 1)]);
      eq(currentSell.status, 201, 'sale still completes');
      eq(currentSell.json.receipt.fbr.status, 'rejected', 'rejected');
      const rej = (await invoices('rejected')).find(
        (item) => item.order_number === currentSell.json.receipt.order_number,
      );
      ok(rej && /HS code/i.test(rej.error), `reason: ${rej?.error}`);
      await fbr('PUT', '/settings', { hs_code: '6109.1000' });
      const fixed = await fbr('POST', `/invoices/${rej.id}/retry`);
      eq(fixed.json.invoice.status, 'posted', 'sent after the fix');
    },
  );

  await step(page, 'defaults can be cleared, and any product can override them', async () => {
    const own = (await fbr('GET', `/products?filter=custom&q=Fbr Tee`)).json;
    ok(
      own.items.some((item) => item.id === tee.id && item.own),
      'the tee shows as having its own details',
    );
    const all = (await fbr('GET', `/products?q=Fbr Mug`)).json;
    const match = all.items.find((item) => item.id === mug.id);
    ok(match && !match.own && match.complete, 'the mug follows the store defaults');
    await fbr('PUT', `/products/${mug.id}`, { hs_code: '6109.1000', rate: '10%', uom: 'Pair' });
    const after = (await fbr('GET', `/products?q=Fbr Mug`)).json.items.find(
      (item) => item.id === mug.id,
    );
    ok(
      after.own && after.rate === '10%' && after.uom === 'Pair',
      'its own details win over the defaults',
    );
    eq(
      after.sale_type,
      'Goods at standard rate (default)',
      'a field left empty still uses the default',
    );
    await fbr('PUT', `/products/${mug.id}`, { hs_code: '', rate: '', uom: '', sale_type: '' });
    ok(
      !(await fbr('GET', `/products?q=Fbr Mug`)).json.items.find((item) => item.id === mug.id).own,
      'back to the defaults',
    );
    const cleared = await fbr('PUT', '/settings', {
      hs_code: '',
      uom: '',
      sale_type: '',
      rate: '',
    });
    eq(cleared.status, 200, 'the store defaults can be cleared');
    eq((await fbr('GET', '')).json.defaults.rate, '', 'and they are empty');
    await fbr('PUT', '/settings', {
      hs_code: '6109.1000',
      uom: 'Numbers, pieces, units',
      sale_type: 'Goods at standard rate (default)',
      rate: '18%',
    });
  });

  await step(
    page,
    'a refund sends a credit note; a second one for the same invoice is refused by FBR',
    async () => {
      const item = S1.items[0];
      const r1 = await as(ta)('POST', `/pos/sales/${S1.id}/refund`, {
        items: [{ orderItemId: item.id, qty: 1 }],
        method: 'cash',
        reason: 'Wrong size',
      });
      eq(r1.status, 201, JSON.stringify(r1.json).slice(0, 300));
      const n1 = r1.json.receipt.fbr.credit_notes;
      eq(n1.length, 1, 'one credit note');
      eq(n1[0].status, 'posted', 'accepted');
      const r2 = await as(ta)('POST', `/pos/sales/${S1.id}/refund`, {
        items: [{ orderItemId: item.id, qty: 1 }],
        method: 'cash',
        reason: 'Changed mind',
      });
      eq(r2.status, 201, 'the refund itself still works');
      const notes = r2.json.receipt.fbr.credit_notes;
      eq(notes.length, 2, 'two notes');
      ok(
        notes.some((note) => note.status === 'rejected'),
        'the second note is rejected by FBR',
      );
    },
  );

  await step(
    page,
    'the FBR fee set in the Console is added to every sale as its own line',
    async () => {
      sql(`UPDATE store_fbr SET pos_fee = 1`);
      const sale = (await as(ta)('POST', '/pos/quote', { items: [line(tee, 1)] })).json;
      eq(sale.fee, 1, 'quote shows the fee');
      eq(sale.total, sale.subtotal + 1, 'and adds it to the total');
      const currentSell = await sell([line(tee, 1)]);
      eq(currentSell.status, 201, JSON.stringify(currentSell.json).slice(0, 200));
      eq(currentSell.json.receipt.fee, 1, 'receipt carries the fee');
      eq(currentSell.json.receipt.total, 2001, 'total includes it');
      eq(currentSell.json.receipt.fbr.status, 'posted', 'FBR invoice still accepted');
      const inv = (await invoices('posted')).find(
        (item) => item.invoice_number === currentSell.json.receipt.fbr.invoice_number,
      );
      eq(inv.total, 2000, 'the fee is not part of the invoice lines');
      sql(`UPDATE store_fbr SET pos_fee = 0`);
      eq((await sell([line(tee, 1)])).json.receipt.fee, 0, 'fee 0 adds nothing');
    },
  );

  await step(
    page,
    'sandbox without a token: the sale completes and the screen says which setting is missing',
    async () => {
      await fbr('PUT', '/settings', { mode: 'sandbox' });
      const object = (await fbr('GET', '')).json;
      eq(object.profiles[0].tokens.sandbox.name, 'FBR_SANDBOX_TOKEN', 'setting name');
      eq(object.profiles[0].tokens.sandbox.set, false, 'not added');
      const currentSell = await sell([line(tee, 1)]);
      eq(currentSell.status, 201, 'sale completes');
      eq(
        currentSell.json.receipt.fbr.status,
        'rejected',
        'marked not sent until the token is added',
      );
      const nt = (await invoices('rejected')).find(
        (item) => item.order_number === currentSell.json.receipt.order_number,
      );
      ok(/FBR_SANDBOX_TOKEN/.test(nt.error), `the reason names the setting: ${nt.error}`);
      await fbr('PUT', '/settings', { mode: 'mock' });
      await fbr('POST', '/retry-all');
    },
  );

  await step(
    page,
    'sandbox tests: the shop tests run and pass against the practice FBR',
    async () => {
      const own = (await fbr('GET', '')).json.profiles.find((profile) => profile.is_default);
      const row = (await fbr('GET', `/scenarios?profile=${own.id}`)).json;
      ok(
        row.items.some((item) => item.retail),
        'scenarios listed',
      );
      const result = (await fbr('POST', '/scenarios/run', { profile_id: own.id, all: false })).json;
      const retail = result.items.filter((item) => item.retail);
      ok(
        retail.some((item) => item.status === 'passed'),
        `passed: ${retail.map((item) => `${item.id}:${item.status}`)}`,
      );
      const all = (
        await fbr('POST', '/scenarios/run', { profile_id: own.id, all: true, buyer_ntn: '7654321' })
      ).json;
      eq(
        all.passed,
        all.ran,
        `every scenario passes in practice mode: ${all.passed} of ${all.ran}`,
      );
    },
  );

  await step(
    page,
    'the admin FBR screen shows the numbers, invoices, setup and tests',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/fbr');
      await page.getByTestId('fbr-tiles').waitFor();
      ok((await page.getByTestId('fbr-rejected').innerText()).trim() !== '', 'tiles show');
      await page.getByText('Setup', { exact: true }).click();
      ok(await page.getByTestId('fbr-ntn').isVisible(), 'business form');
      await page.getByText('Sandbox tests', { exact: true }).click();
      await page.getByTestId('fbr-run-retail').waitFor();
      ok(/[?&]tab=tests/.test(page.url()), 'the tab is in the address');
      await page.reload();
      await page.getByTestId('fbr-run-retail').waitFor();
      await page.goBack();
      await page.getByTestId('fbr-ntn').waitFor();
      await page.goForward();
      await page.getByTestId('fbr-run-retail').waitFor();
      await go(page, '/admin/fbr?tab=setup');
      await page.getByTestId('fbr-ntn').waitFor();
      await go(page, '/admin/fbr');
      await page.getByTestId('fbr-tiles').waitFor();
      await page.getByText('Sandbox tests', { exact: true }).click();
      await page.getByTestId('fbr-run-retail').waitFor();
      await page.screenshot({ path: 'e2e-report/shot-fbr-tests.png' });
      await page.getByText('Setup', { exact: true }).click();
      await page.getByTestId('fbr-ntn').waitFor();
      await page.screenshot({ path: 'e2e-report/shot-fbr-setup.png', fullPage: true });
      await page.getByText('Invoices', { exact: true }).click();
      await page.getByText(S1.order_number).first().waitFor();
      await page.screenshot({ path: 'e2e-report/shot-fbr-invoices.png' });
    },
  );

  await step(page, 'the till shows the FBR invoice number and QR code on the receipt', async () => {
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear()).catch(() => {});
    await go(page, '/login');
    await page.locator('input[type=email]').fill(`fbr.cashier.${RUN}@example.com`);
    await page.locator('input[type=password]').fill('Passw0rd!x');
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL(/\/pos/, { timeout: 10000 });
    await page.getByTestId('open-sales').click();
    await page.getByTestId('sale-row').filter({ hasText: S1.order_number }).first().click();
    await page.getByTestId('receipt-qr').waitFor({ timeout: 8000 });
    ok(
      (await page.getByTestId('receipt-fbr-no').innerText()).includes('DI'),
      'invoice number printed',
    );
    await page.screenshot({ path: 'e2e-report/shot-fbr-receipt.png' });
  });
});
