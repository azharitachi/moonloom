import { execFileSync } from 'node:child_process';
import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// Provincial sales tax (Punjab, 16%): the shop, checkout, orders, the till, reports and the admin all follow the store's tax setting.
section('tax', async (page) => {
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
  const setTax = (mode, province, rate, includes = 0, ship = 0) =>
    sql(
      `DELETE FROM store_tax; ${
        mode === 'none'
          ? ''
          : `INSERT INTO store_tax (id, mode, province, rate, prices_include_tax, tax_shipping, updated_at) VALUES (1, '${mode}', ${province ? `'${province}'` : 'NULL'}, ${rate}, ${includes}, ${ship}, '${now()}');`
      }`,
    );
  const settings = async () =>
    (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: { authorization: `Bearer ${text}` } });
  const make = async (name, price, extra = {}) => {
    const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
    const response = await api.call('POST', '/admin/products', {
      category_id: cat.id,
      name: `${name} ${RUN}`,
      price,
      cost_price: 400,
      is_active: true,
      variants: [{ size: 'Standard', color: 'Standard', stock: 60, price: '' }],
      ...extra,
    });
    ok(
      response.status === 201,
      `product ${name}: ${response.status} ${JSON.stringify(response.json).slice(0, 200)}`,
    );
    return response.json.product;
  };
  const full = async (currentTee) =>
    (await api.call('GET', `/products/${currentTee.slug}`, null, { auth: false })).json.product;
  const quote = (items, code) => api.call('POST', '/cart/quote', { items, code }, { auth: false });
  const order = (items, extra = {}) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Tax Buyer', email: `tax.${RUN}@example.com`, phone: '03005550199' },
        shipping: { address: '5 Revenue Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items,
        ...extra,
      },
      { auth: false },
    );
  let tee;
  let soap;
  let fee;
  let ship;
  // an earlier section may have left FBR on; a store with provincial tax never has it, so this section turns it off and puts it back at the end
  const fbrWas = !!(await api.call('GET', '/admin/fbr')).json?.enabled;
  if (fbrWas) sql('UPDATE store_fbr SET enabled = 0;');

  await step(
    page,
    'a store with no tax shows none: no flag, no tax on a quote or an order',
    async () => {
      setTax('none');
      eq((await settings()).tax, null, 'no tax flag');
      tee = await make('Tax Tee', 1000);
      const currentQuote = await quote([{ variantId: (await full(tee)).variants[0].id, qty: 2 }]);
      eq(currentQuote.json.tax, 0, 'no tax on the quote');
      eq((await api.call('GET', '/admin/tax')).json.mode, 'none', 'admin tax is off');
      eq((await api.call('PUT', '/admin/tax', { rate: 10 })).status, 400, 'nothing to change');
      eq(
        (await api.call('GET', '/admin/reports/tax?from=2020-01-01&to=2099-01-01')).status,
        404,
        'no tax report',
      );
    },
  );

  await step(page, 'Punjab 16%: the shop learns about it and a quote adds the tax', async () => {
    setTax('provincial', 'punjab', 16, 0);
    const currentSettings = await settings();
    eq(currentSettings.tax.mode, 'provincial', 'mode');
    eq(currentSettings.tax.province, 'punjab', 'province');
    eq(currentSettings.tax.rate, 16, 'rate');
    eq(currentSettings.tax.includes, false, 'prices exclude tax');
    ok(/Punjab/.test(currentSettings.tax.label), currentSettings.tax.label);
    soap = await make('Tax Soap', 500, {});
    const value = (await full(tee)).variants[0].id;
    const query = (await quote([{ variantId: value, qty: 2 }])).json;
    eq(query.tax, 320, '16% of 2,000');
    eq(query.taxIncluded, false, 'added on top');
    eq(query.total, query.subtotal - query.discount + query.shipping + 320, 'the total carries it');
    eq(query.lines[0].taxRate, 16, 'the line rate');
    ship = query.shipping;
  });

  await step(
    page,
    'an order stores the tax, the rate and the rule it was charged under',
    async () => {
      const value = (await full(tee)).variants[0].id;
      const currentOrder = await order([{ variantId: value, qty: 2 }]);
      eq(currentOrder.status, 201, JSON.stringify(currentOrder.json).slice(0, 300));
      const object = currentOrder.json.order;
      eq(object.tax, 320, 'order tax');
      eq(object.total, 2000 + ship + 320, 'order total');
      eq(object.tax_included, false, 'tax was added');
      const note = JSON.parse(object.tax_note);
      eq(note.province, 'punjab', 'province frozen on the order');
      eq(note.rate, 16, 'rate frozen on the order');
      const mine = (await api.call('GET', `/admin/orders?limit=5`)).json.items.find(
        (item) => item.id === object.id,
      );
      eq(mine.tax, 320, 'admin sees the tax');
      const one = (await api.call('GET', `/admin/orders/${object.id}`)).json.order;
      eq(one.items[0].tax_rate, 16, 'the line keeps its rate');
    },
  );

  await step(page, 'a product rate beats the store rate, and 0 is exempt', async () => {
    const own = await api.call('PUT', `/admin/products/${soap.id}`, {
      ...(await api.call('GET', `/admin/products/${soap.id}`)).json.product,
      category_id: soap.category_id,
      tax_rate: 0,
      variants: (await full(soap)).variants,
    });
    eq(own.status, 200, JSON.stringify(own.json).slice(0, 300));
    eq((await api.call('GET', `/admin/products/${soap.id}`)).json.product.tax_rate, 0, 'saved 0');
    const bad = await api.call('PUT', `/admin/products/${soap.id}`, {
      ...(await api.call('GET', `/admin/products/${soap.id}`)).json.product,
      category_id: soap.category_id,
      tax_rate: 99,
      variants: (await full(soap)).variants,
    });
    eq(bad.status, 400, 'a rate above 50 is refused');
    const taxed = (
      await quote([
        { variantId: (await full(tee)).variants[0].id, qty: 1 },
        { variantId: (await full(soap)).variants[0].id, qty: 1 },
      ])
    ).json;
    eq(taxed.tax, 160, 'only the tee is taxed');
    eq(taxed.lines.find((line) => line.price === 500).taxRate, 0, 'the exempt line shows 0');
  });

  await step(
    page,
    'the admin changes the rate and switches to prices that include tax',
    async () => {
      const value = (await full(tee)).variants[0].id;
      eq(
        (await api.call('PUT', '/admin/tax', { rate: 99 })).status,
        400,
        'a silly rate is refused',
      );
      const response = await api.call('PUT', '/admin/tax', {
        rate: 10,
        includes: true,
        registrationNo: 'STRN 1234567',
        businessName: 'Tax Test Traders',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.rate, 10, 'new rate');
      eq(response.json.mode, 'provincial', 'the province is not the owner’s to change');
      eq(response.json.standardRate, 16, 'the standard rate is still shown');
      eq(
        (await api.call('PUT', '/admin/tax', { province: 'sindh', mode: 'none' })).json.mode,
        'provincial',
        'mode and province ignored',
      );
      const query = (await quote([{ variantId: value, qty: 2 }])).json;
      eq(query.tax, 182, '10% inside 2,000');
      eq(query.taxIncluded, true, 'inside the price');
      eq(
        query.total,
        query.subtotal - query.discount + query.shipping,
        'the total does not change',
      );
      const currentOrder = (await order([{ variantId: value, qty: 2 }])).json.order;
      eq(currentOrder.tax, 182, 'order tax');
      eq(currentOrder.total, 2000 + ship, 'order total');
      // an older order keeps what it was charged
      const old = (await api.call('GET', '/admin/orders?limit=20')).json.items.filter(
        (item) => item.tax === 320,
      );
      ok(old.length >= 1, 'the earlier 320 order is untouched');
      const text = (await api.call('GET', '/admin/tax')).json;
      ok(text.last30.tax >= 502, `tax collected ${text.last30.tax}`);
    },
  );

  await step(page, 'delivery is taxed only when the owner turns that on', async () => {
    const value = (await full(tee)).variants[0].id;
    setTax('provincial', 'punjab', 16, 0, 1);
    const query = (await quote([{ variantId: value, qty: 1 }])).json;
    const expect = 160 + (query.shipping ? Math.round((query.shipping * 16) / 100) : 0);
    eq(query.tax, expect, 'tax on goods and delivery');
    eq((await settings()).tax.shipping, true, 'the shop knows');
    setTax('provincial', 'punjab', 16, 0, 0);
  });

  await step(page, 'the sales tax report and the dashboard show what was collected', async () => {
    const result = (await api.call('GET', '/admin/reports/tax?range=30d')).json;
    ok(result.totals.tax >= 502, `report tax ${result.totals.tax}`);
    eq(result.totals.excluding_tax, result.totals.sales - result.totals.tax, 'sales before tax');
    eq(result.tax.mode, 'provincial', 'report says provincial');
    ok(result.rows.length >= 1, 'a day row');
    const text = (await api.call('GET', '/admin/reports/summary?range=30d')).json;
    ok(text.kpis.tax >= 502, `summary tax ${text.kpis.tax}`);
    eq((await api.call('GET', '/admin/reports/options')).json.tax, true, 'the report is offered');
    const data = (await api.call('GET', '/admin/dashboard')).json;
    ok(data.taxCollected >= 502, `dashboard tax ${data.taxCollected}`);
  });

  await step(page, 'the cart and checkout show the tax line and the total with it', async () => {
    const full1 = await full(tee);
    await go(page, `/product/${tee.slug}`);
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await go(page, '/'); // the cart is the side panel, open by default
    const line = page.locator('.totals-tax').first();
    await line.waitFor({ timeout: 10000 });
    ok(/Punjab sales tax \(16%\)/.test(await line.innerText()), await line.innerText());
    ok(/160/.test(await line.innerText()), 'Rs. 160 is shown');
    const grand = await page.locator('.totals .grand').first().innerText();
    const digits = Number(grand.replace(/[^\d]/g, ''));
    eq(digits, 1000 + ship + 160, `the total shown is ${grand}`);
    await page.screenshot({ path: 'e2e-report/tax-cart.png' });
    ok(full1, 'seen');
  });

  await step(
    page,
    'the admin gets a Sales tax page, a product tax field and no FBR page',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/tax');
      await page.getByTestId('tax-page').waitFor({ timeout: 10000 });
      ok(/Punjab/.test(await page.locator('main').innerText()), 'the province is named');
      eq(await page.getByTestId('tax-rate').inputValue(), '16', 'the rate shows');
      await page.getByTestId('tax-rate').fill('15');
      await page.getByTestId('tax-regno').fill('NTN 7654321');
      await page.getByRole('button', { name: 'Save changes' }).click();
      await page.getByText('Sales tax saved').waitFor({ timeout: 10000 });
      const text = (await api.call('GET', '/admin/tax')).json;
      eq(text.rate, 15, 'saved');
      eq(text.registrationNo, 'NTN 7654321', 'registration saved');
      await page.screenshot({ path: 'e2e-report/tax-admin.png' });
      // the menu: Sales tax is there, FBR is not (FBR is off in this store, and provincial stores never use it)
      // we are on the Sales tax page, so the Settings tabs are showing
      const nav = await page.locator('.sec-tabs').innerText();
      ok(/Sales tax/.test(nav), 'Sales tax in the Settings tabs');
      ok(!/\bFBR\b/.test(nav), 'no FBR in the Settings tabs');
      await api.call('PUT', '/admin/tax', { rate: 16 });
      // the product form
      await go(page, `/admin/products/${tee.id}`);
      const byTestId = page.getByTestId('product-tax-rate');
      await byTestId.waitFor({ timeout: 10000 });
      await page.screenshot({ path: 'e2e-report/tax-product.png' });
      // the report picker offers the tax report
      await go(page, '/admin/reports?r=tax');
      await page.getByTestId('rp-tax').waitFor({ timeout: 10000 });
      await page.screenshot({ path: 'e2e-report/tax-report.png' });
    },
  );

  await step(page, 'the till charges tax, prints it on the receipt and refunds it', async () => {
    sql(
      `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
    );
    try {
      const br = (
        await api.call('POST', '/admin/branches', {
          name: `Tax outlet ${RUN}`,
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
      const email = `tax.cashier.${RUN}@example.com`;
      await api.call('POST', '/admin/pos/cashiers', {
        name: 'Tax Cashier',
        email,
        password: 'Passw0rd!x',
        branchId: br.id,
        maxDiscountPct: 10,
        canRefund: true,
      });
      const ta = (
        await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false })
      ).json.token;
      const till = as(ta);
      const value = (await full(tee)).variants[0].id;
      await api.call('PUT', `/admin/branches/${br.id}/stock`, {
        items: [{ variantId: value, stock: 20 }],
      });
      eq((await till('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');
      const quoteR = await till('POST', '/pos/quote', { items: [{ variantId: value, qty: 2 }] });
      eq(quoteR.json.tax, 320, 'the till quote carries the tax');
      eq(quoteR.json.total, 2320, 'tax added to the total');
      eq(quoteR.json.tax_info.rate, 16, 'the quote names the rule');
      const sale = await till('POST', '/pos/sales', {
        clientId: `tax-${RUN}-${Math.random().toString(36).slice(2, 8)}`,
        items: [{ variantId: value, qty: 2 }],
        payments: [{ method: 'cash', amount: 3000 }],
      });
      eq(sale.status, 201, JSON.stringify(sale.json).slice(0, 300));
      const { receipt } = sale.json;
      eq(receipt.tax, 320, 'receipt tax');
      eq(receipt.total, 2320, 'receipt total');
      eq(receipt.tax_included, false, 'tax added');
      eq(receipt.items[0].tax_rate, 16, 'line rate on the receipt');
      eq(receipt.tax_info.province, 'punjab', 'the receipt names the rule');
      // refund one of the two: the customer gets its price and its tax back
      const refund = await till('POST', `/pos/sales/${receipt.id}/refund`, {
        items: [{ orderItemId: receipt.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'changed mind',
        restock: true,
      });
      eq(refund.status, 201, JSON.stringify(refund.json).slice(0, 300));
      eq(refund.json.refund.amount, 1160, 'half of Rs. 2,320');
      const rest = await till('POST', `/pos/sales/${receipt.id}/refund`, {
        items: [{ orderItemId: receipt.items[0].id, qty: 1 }],
        method: 'cash',
        reason: 'the rest',
        restock: true,
      });
      eq(rest.json.refund.amount, 1160, 'the rest, so nothing is left over');
    } finally {
      sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;'); // the other sections run as an online-only store
    }
  });

  await step(
    page,
    'the Excel import reads tax_rate: 16, 5%, Exempt; blank keeps; nonsense is refused',
    async () => {
      setTax('provincial', 'punjab', 16, 0);
      const prefix = `tx${RUN}`;
      const cat = { name: `Tax cat ${prefix}`, __row: 2 };
      const prod = (name, rate, row) => ({
        name: `${name} ${prefix}`,
        category: cat.name,
        price: 800,
        stock: 5,
        ...(rate === undefined ? {} : { tax_rate: rate }),
        __row: row,
      });
      const imp = (products, { dry = false } = {}) =>
        api.call('POST', `/admin/import${dry ? '?dry=1' : ''}`, {
          mode: 'merge',
          sheets: { categories: [cat], products },
        });
      const bad = await imp([prod('Bad rate', 'lots', 2)], { dry: true });
      eq(bad.json.ok, false, 'a word is not a rate');
      ok(/tax_rate/.test(JSON.stringify(bad.json.errors)), JSON.stringify(bad.json.errors));
      const currentImp = await imp([
        prod('Rate sixteen', '16', 2),
        prod('Rate five', '5%', 3),
        prod('Rate exempt', 'Exempt', 4),
        prod('Rate blank', undefined, 5),
      ]);
      eq(
        currentImp.json.ok && currentImp.json.applied,
        true,
        JSON.stringify(currentImp.json).slice(0, 300),
      );
      const rate = async (number) =>
        (await api.call('GET', `/admin/products?q=${encodeURIComponent(`${number} ${prefix}`)}`))
          .json.items[0].tax_rate;
      eq(await rate('Rate sixteen'), 16, '16');
      eq(await rate('Rate five'), 5, '5%');
      eq(await rate('Rate exempt'), 0, 'Exempt is 0');
      eq(await rate('Rate blank'), null, 'blank is the store rate');
      // a blank cell on a second import keeps what is saved
      await imp([prod('Rate five', undefined, 3)]);
      eq(await rate('Rate five'), 5, 'blank keeps 5');
      // the shop uses the imported rate
      const item = (
        await api.call('GET', `/admin/products?q=${encodeURIComponent(`Rate five ${prefix}`)}`)
      ).json.items[0];
      const query = (await quote([{ variantId: (await full(item)).variants[0].id, qty: 1 }])).json;
      eq(query.tax, 40, '5% of 800');
      // a store without tax ignores the column and says nothing is wrong
      setTax('none');
      const off = await imp([prod('Rate sixteen', '12', 2)]);
      eq(off.json.ok, true, JSON.stringify(off.json).slice(0, 200));
      eq(await rate('Rate sixteen'), 16, 'a store with no tax leaves the rate alone');
    },
  );

  await step(
    page,
    'a federal store charges 18% with no province; the orders keep the label',
    async () => {
      setTax('federal', null, 18, 1);
      const currentSettings = await settings();
      eq(currentSettings.tax.mode, 'federal', 'mode');
      eq(currentSettings.tax.province, null, 'no province');
      const value = (await full(tee)).variants[0].id;
      const query = (await quote([{ variantId: value, qty: 1 }])).json;
      eq(query.tax, 153, '18% inside 1,000');
      const currentOrder = (await order([{ variantId: value, qty: 1 }])).json.order;
      eq(JSON.parse(currentOrder.tax_note).mode, 'federal', 'frozen as federal');
    },
  );

  await step(page, 'turning tax off again leaves old orders as they were', async () => {
    setTax('none');
    eq((await settings()).tax, null, 'flag gone');
    const value = (await full(tee)).variants[0].id;
    eq((await quote([{ variantId: value, qty: 1 }])).json.tax, 0, 'no tax');
    const currentOrder = (await order([{ variantId: value, qty: 1 }])).json.order;
    eq(currentOrder.tax, 0, 'no tax on the order');
    eq(currentOrder.total, 1000 + ship, 'plain total');
    const old = (await api.call('GET', '/admin/orders?limit=30')).json.items.filter(
      (item) => item.tax === 320,
    );
    ok(old.length >= 1, 'old taxed orders keep their tax');
    // saving a product with the field hidden must not wipe a saved rate
    const { product } = (await api.call('GET', `/admin/products/${soap.id}`)).json;
    const body = {
      ...product,
      category_id: product.category_id,
      variants: (await full(soap)).variants,
    };
    delete body.tax_rate;
    eq((await api.call('PUT', `/admin/products/${soap.id}`, body)).status, 200, 'saved');
    eq((await api.call('GET', `/admin/products/${soap.id}`)).json.product.tax_rate, 0, 'rate kept');
  });

  if (fbrWas) sql('UPDATE store_fbr SET enabled = 1;'); // as it was
  void fee;
});
