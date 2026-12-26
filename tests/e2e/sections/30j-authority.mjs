import { execFileSync } from 'node:child_process';
import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// Provincial authority connectors (PRA, SRB, KPRA) in practice mode: the till reports sales and refunds, the receipt carries the
// authority's number and QR, credentials are kept out of every response, failures wait and are retried.
section('authority', async (page) => {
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
  const setTax = (mode, province, includes = 0) =>
    sql(
      `DELETE FROM store_tax; ${
        mode === 'none'
          ? ''
          : `INSERT INTO store_tax (id, mode, province, rate, prices_include_tax, tax_shipping, registration_no, business_name, updated_at) VALUES (1, '${mode}', ${province ? `'${province}'` : 'NULL'}, 16, ${includes}, 0, '1234567-8', 'Authority Cafe', '${now()}');`
      }`,
    );
  const settings = async () => (await api.call('GET', '/settings?parts=all')).json;
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: { authorization: `Bearer ${text}` } });
  const ov = async () => (await api.call('GET', '/admin/authority')).json;
  const fbrWas = !!(await api.call('GET', '/admin/fbr')).json?.enabled;
  if (fbrWas) sql('UPDATE store_fbr SET enabled = 0;');
  sql('DELETE FROM store_authority; DELETE FROM authority_pos;');
  const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
  const made = await api.call('POST', '/admin/products', {
    category_id: cat.id,
    name: `Authority Latte ${RUN}`,
    price: 1000,
    cost_price: 300,
    is_active: true,
    variants: [{ size: 'Standard', color: 'Standard', stock: 60, price: '' }],
  });
  eq(made.status, 201, 'product');
  const { slug } = made.json.product;
  const value = (await api.call('GET', `/products/${slug}`, null, { auth: false })).json.product
    .variants[0].id;

  let till;
  const sell = async (qty = 2) => {
    const currentTill = await till('POST', '/pos/sales', {
      clientId: `auth-${RUN}-${Math.random().toString(36).slice(2, 9)}`,
      items: [{ variantId: value, qty }],
      payments: [{ method: 'cash', amount: 100000 }],
    });
    eq(currentTill.status, 201, JSON.stringify(currentTill.json).slice(0, 300));
    return currentTill.json.receipt;
  };
  const row = async (kind, ref) =>
    (await api.call('GET', '/admin/authority/invoices?limit=100')).json.items.find(
      (item) => item.kind === kind && item.order_id === ref,
    );

  try {
    await step(page, 'a store with no provincial tax has no connector', async () => {
      setTax('none');
      eq((await ov()).available, false, 'not available');
      eq((await settings()).authority, null, 'no flag');
      eq(
        (await api.call('PUT', '/admin/authority/settings', { enabled: true })).status,
        404,
        'settings refused',
      );
      setTax('federal');
      eq((await ov()).available, false, 'federal uses FBR');
      setTax('provincial', 'balochistan');
      eq((await ov()).available, false, 'BRA has no public interface');
      setTax('provincial', 'ict');
      eq((await ov()).available, false, 'ICT uses FBR');
    });

    await step(
      page,
      'Punjab: PRA is offered, needs a registration number, never returns a secret',
      async () => {
        sql(
          `DELETE FROM store_tax; INSERT INTO store_tax (id, mode, province, rate, prices_include_tax, tax_shipping, updated_at) VALUES (1, 'provincial', 'punjab', 16, 0, 0, '${now()}');`,
        );
        const currentSettings = await settings();
        eq(currentSettings.authority.short, 'PRA', 'flag');
        eq(currentSettings.authority.enabled, false, 'off');
        const object = await ov();
        eq(object.authority.code, 'pra', 'authority');
        eq(object.authority.needs_pct, true, 'PRA needs a PCT code');
        eq(
          (await api.call('PUT', '/admin/authority/settings', { enabled: true })).status,
          400,
          'no registration number yet',
        );
        setTax('provincial', 'punjab', 0);
        eq(
          (await api.call('PUT', '/admin/authority/settings', { pct_code: '12' })).status,
          400,
          'a short PCT code',
        );
        const put = await api.call('PUT', '/admin/authority/outlets/default', {
          pos_id: '4455',
          secret_sandbox: 'sandbox-token-ABCDEFG1',
          secret_production: 'live-token-XYZ98765',
        });
        eq(put.status, 200, JSON.stringify(put.json).slice(0, 200));
        const text = JSON.stringify(put.json);
        ok(
          !text.includes('sandbox-token') && !text.includes('live-token'),
          'the secrets are not returned',
        );
        const data = put.json.outlets.find((outlet) => outlet.is_default);
        eq(data.sandbox.hint, '••••EFG1', 'only the last four');
        eq(data.production.set, true, 'live saved');
        eq(
          (await api.call('PUT', '/admin/authority/outlets/default', { pos_id: '4455' })).json
            .outlets[0].sandbox.set,
          true,
          'leaving the secret empty keeps it',
        );
      },
    );

    await step(page, 'what the owner types is validated and nothing is half saved', async () => {
      const put = (path, other) => api.call('PUT', `/admin/authority/${path}`, other);
      eq((await put('outlets/default', { pos_id: '44 55' })).status, 400, 'a POS ID with a space');
      eq(
        (await put('outlets/default', { pos_id: '4455', secret_sandbox: 'abc' })).status,
        400,
        'a too short token',
      );
      eq(
        (await put('outlets/default', { pos_id: '4455', secret_sandbox: 'has a space inside' }))
          .status,
        400,
        'a token with spaces',
      );
      eq(
        (await put('outlets/default', { username: 'x'.repeat(200) })).status,
        400,
        'a very long user name',
      );
      eq((await put('outlets/nope-branch', { pos_id: '1' })).status, 404, 'an unknown branch');
      eq((await put('settings', { mode: 'yolo' })).status, 400, 'an unknown mode');
      eq((await put('settings', { enabled: 'yes' })).status, 400, 'a flag must be true or false');
      eq((await put('settings', { pct_code: 'abc' })).status, 400, 'a PCT code is digits');
      // going live needs the live credentials first
      await put('outlets/default', { secret_production: null });
      const live = await put('settings', {
        enabled: true,
        mode: 'production',
        pct_code: '9801.1000',
      });
      eq(live.status, 400, 'no live token yet');
      ok(/live service/.test(live.json.error), live.json.error);
      eq((await ov()).mode, 'mock', 'nothing changed');
      await put('outlets/default', { secret_production: 'live-token-XYZ98765' });
      eq(
        (await api.call('GET', '/admin/authority/invoices?status=bogus')).json.items.length,
        0,
        'an unknown filter finds nothing',
      );
      eq(
        (await api.call('GET', '/admin/authority/invoices?q=%25_%5C')).status,
        200,
        'wildcards in the search are harmless',
      );
    });

    await step(
      page,
      'the till reports a sale (practice): number, QR and a clear setup message first',
      async () => {
        sql(
          `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
        );
        const br = (
          await api.call('POST', '/admin/branches', {
            name: `Authority outlet ${RUN}`,
            address: '1 Revenue Road',
            city: 'Lahore',
            phone: '042 111 2222',
            lat: 31.53,
            lng: 74.36,
            delivers: true,
            pickup: true,
            radius_km: 10,
            delivery_fee: 100,
          })
        ).json.branch;
        const email = `auth.cashier.${RUN}@example.com`;
        await api.call('POST', '/admin/pos/cashiers', {
          name: 'Authority Cashier',
          email,
          password: 'Passw0rd!x',
          branchId: br.id,
          maxDiscountPct: 10,
          canRefund: true,
        });
        const ta = (
          await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false })
        ).json.token;
        till = as(ta);
        await api.call('PUT', `/admin/branches/${br.id}/stock`, {
          items: [{ variantId: value, stock: 40 }],
        });
        eq((await till('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');

        eq(
          (await api.call('PUT', '/admin/authority/settings', { enabled: true, mode: 'mock' }))
            .status,
          200,
          'on',
        );
        const r1 = await sell(2); // no PCT code yet
        eq(r1.authority.status, 'rejected', 'the setup is incomplete');
        const bad = await row('sale', r1.id);
        ok(/PCT code/.test(bad.error), bad.error);
        eq(
          (await api.call('PUT', '/admin/authority/settings', { pct_code: '9801.1000' })).status,
          200,
          'pct',
        );
        const again = await api.call('POST', `/admin/authority/invoices/${bad.id}/retry`);
        eq(again.json.status, 'posted', JSON.stringify(again.json));

        const rec = (await till('GET', `/pos/sales/${r1.id}`)).json.receipt;
        eq(rec.authority.status, 'posted', 'receipt');
        eq(rec.authority.authority, 'PRA', 'name');
        ok(/^900001-\d{8}$/.test(rec.authority.invoice_number), rec.authority.invoice_number);
        ok(rec.authority.qr_url.includes('PRAInvNo='), rec.authority.qr_url);
        eq(rec.authority.mock, true, 'marked practice');
        const detail = (await api.call('GET', `/admin/authority/invoices/${bad.id}`)).json;
        eq(detail.request.TotalBillAmount, 2320, 'bill amount');
        eq(detail.request.TotalTaxCharged, 320, 'tax');
        eq(detail.request.TotalSaleValue, 2000, 'value before tax');
        eq(detail.request.USIN, rec.order_number, 'our number is the USIN');
      },
    );

    await step(page, 'a refund becomes a credit note that points at the sale', async () => {
      const sale = await sell(2);
      const rf = await till('POST', `/pos/sales/${sale.id}/refund`, {
        items: [{ orderItemId: sale.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'changed mind',
        restock: true,
      });
      eq(rf.status, 201, JSON.stringify(rf.json).slice(0, 200));
      const list = (await api.call('GET', '/admin/authority/invoices?limit=100')).json.items;
      const batch = list.find((item) => item.kind === 'note' && item.order_id === sale.id);
      ok(batch && batch.status === 'posted', JSON.stringify(batch));
      const data = (await api.call('GET', `/admin/authority/invoices/${batch.id}`)).json;
      eq(data.request.InvoiceType, 3, 'a credit note');
      eq(data.request.RefUSIN, sale.order_number, 'points at the sale');
      eq(data.request.TotalBillAmount, 1160, 'half of Rs. 2,320');
      const after = (await till('GET', `/pos/sales/${sale.id}`)).json.receipt;
      eq(after.authority.credit_notes.length, 1, 'receipt lists the credit note');
    });

    await step(
      page,
      'prices that include tax: the tax is carved out and the sums still agree',
      async () => {
        setTax('provincial', 'punjab', 1);
        const currentSell = await sell(1);
        eq(
          currentSell.authority.status,
          'posted',
          'accepted by the practice authority, which checks the sums',
        );
        const number = (
          await api.call('GET', '/admin/authority/invoices?limit=100')
        ).json.items.find((item) => item.order_id === currentSell.id);
        const data = (await api.call('GET', `/admin/authority/invoices/${number.id}`)).json;
        eq(data.request.TotalBillAmount, 1000, 'the shelf price');
        eq(data.request.TotalTaxCharged, 138, '16/116 of 1,000');
        eq(data.request.TotalSaleValue, 862, 'before tax');
        setTax('provincial', 'punjab', 0);
      },
    );

    await step(
      page,
      'when the authority cannot be reached the sale still completes and is sent later',
      async () => {
        await api.call('PUT', '/admin/authority/settings', { mock_down: true });
        const currentSell = await sell(1);
        eq(currentSell.authority.status, 'pending', 'waiting');
        const item = (await api.call('GET', '/admin/authority/invoices?limit=100')).json.items.find(
          (entry) => entry.order_id === currentSell.id,
        );
        eq(item.status, 'pending', 'queued');
        ok(item.next_try_at, 'a next try is planned');
        await api.call('PUT', '/admin/authority/settings', { mock_down: false });
        const all = await api.call('POST', '/admin/authority/retry-all');
        ok(all.json.posted >= 1, JSON.stringify(all.json));
        eq(
          (await till('GET', `/pos/sales/${currentSell.id}`)).json.receipt.authority.status,
          'posted',
          'sent after it came back',
        );
      },
    );

    await step(
      page,
      'the sale is sent once: a repeated till request does not make a second invoice',
      async () => {
        const clientId = `dup-${RUN}`;
        const body = {
          clientId,
          items: [{ variantId: value, qty: 1 }],
          payments: [{ method: 'cash', amount: 5000 }],
        };
        const currentTill = await till('POST', '/pos/sales', body);
        const other = await till('POST', '/pos/sales', body);
        eq(currentTill.json.receipt.id, other.json.receipt.id, 'same sale');
        const rows = (
          await api.call('GET', '/admin/authority/invoices?limit=100')
        ).json.items.filter((item) => item.order_id === currentTill.json.receipt.id);
        eq(rows.length, 1, 'one invoice row');
      },
    );

    await step(page, 'KPRA (Khyber Pakhtunkhwa) and SRB (Sindh) follow the province', async () => {
      setTax('provincial', 'kpk');
      eq((await settings()).authority.short, 'KPRA', 'flag');
      eq((await ov()).authority.needs_pct, false, 'no PCT code for KPRA');
      const currentSell = await sell(1);
      eq(currentSell.authority.authority, 'KPRA', 'receipt names KPRA');
      eq(currentSell.authority.status, 'posted', 'posted');
      ok(currentSell.authority.qr_url.includes('pos_id='), currentSell.authority.qr_url);
      setTax('provincial', 'sindh');
      const object = await ov();
      eq(object.authority.short, 'SRB', 'SRB');
      eq(object.authority.needs_username, true, 'SRB asks for a user name');
      const sale = await sell(1);
      eq(sale.authority.authority, 'SRB', 'receipt names SRB');
      eq(sale.authority.status, 'posted', 'posted');
      ok(sale.authority.qr_url.includes('srb.gos.pk'), sale.authority.qr_url);
      // SRB's credit-note format is not confirmed: the refund is flagged, not guessed
      const rf = await till('POST', `/pos/sales/${sale.id}/refund`, {
        items: [{ orderItemId: sale.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'returned',
        restock: true,
      });
      eq(rf.status, 201, 'the refund itself works');
      const job = (await api.call('GET', '/admin/authority/invoices?limit=100')).json.items.find(
        (item) => item.kind === 'note' && item.order_id === sale.id,
      );
      eq(job.status, 'rejected', 'flagged');
      ok(/SRB/.test(job.error), job.error);
      eq(
        (await api.call('POST', `/admin/authority/invoices/${job.id}/dismiss`)).status,
        200,
        'dismissed',
      );
      eq((await ov()).stats.rejected >= 0, true, 'stats still load');
    });

    await step(
      page,
      'the admin screens show the invoices and the setup (screenshots)',
      async () => {
        setTax('provincial', 'punjab');
        await adminLogin(page);
        await go(page, '/admin/authority');
        await page.getByTestId('authority-page').waitFor({ timeout: 15000 });
        await page.getByTestId('authority-stats').waitFor({ timeout: 10000 });
        await page.screenshot({ path: 'e2e-report/authority-invoices.png' });
        await go(page, '/admin/authority?tab=setup');
        await page.getByTestId('authority-setup').waitFor({ timeout: 10000 });
        await page.screenshot({ path: 'e2e-report/authority-setup.png' });
        await page.getByRole('cell', { name: 'Store default' }).first().click();
        await page.getByTestId('authority-outlet-form').waitFor({ timeout: 10000 });
        await page.waitForTimeout(600); // the drawer slides in
        await page.screenshot({ path: 'e2e-report/authority-credentials.png' });
      },
    );

    await step(
      page,
      'changing the store to no provincial tax switches reporting off by itself',
      async () => {
        setTax('federal');
        eq((await ov()).available, false, 'gone');
        const currentSell = await sell(1);
        ok(!currentSell.authority || !currentSell.authority.enabled, 'nothing is sent');
        eq((await settings()).authority, null, 'no flag');
      },
    );
  } finally {
    setTax('none');
    sql(
      'DELETE FROM store_authority; DELETE FROM authority_pos; DELETE FROM store_pos; DELETE FROM store_fulfilment;',
    );
    if (fbrWas) sql('UPDATE store_fbr SET enabled = 1;');
  }
});
