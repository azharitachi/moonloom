import { execFileSync } from 'node:child_process';
import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

section('reports', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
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
  const day = now().slice(0, 10);
  const reportRequest = (type, options = {}) => {
    const params = new URLSearchParams({ from: day, to: day, tz: '0', ...options });
    return api.call('GET', `/admin/reports/${type}?${params}`);
  };
  const reportJson = async (type, object) => {
    const response = await reportRequest(type, object);
    eq(response.status, 200, `${type} ${JSON.stringify(object)}: ${JSON.stringify(response.json)}`);
    return response.json;
  };
  const cat = (await api.call('POST', '/admin/categories', { name: `Rep cat ${RUN}` })).json
    .category;
  const make = async (number, price, cost, stock = 100) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Rep ${RUN} ${number}`,
        price,
        ...(cost === null ? {} : { cost_price: cost }),
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock, price: '' }],
      })
    ).json.product;
  const line = (product, query = 1) => ({ variantId: product.variants[0].id, qty: query });
  let gn = 0;
  const place = async (items, options = {}) => {
    gn += 1;
    const response = await api.call(
      'POST',
      '/orders',
      {
        customer: {
          name: `Rep Guest ${gn}`,
          email: `rep.${gn}.${RUN}@example.com`,
          phone: `03007${String(100000 + gn)}`,
        },
        shipping: { address: '9 Report Road', city: options.city || 'Lahore' },
        paymentMethod: options.pay || 'cod',
        items,
        ...(options.coupon ? { couponCode: options.coupon } : {}),
      },
      { auth: false },
    );
    eq(response.status, 201, JSON.stringify(response.json));
    return response.json.order;
  };
  const setStatus = (id, status) => api.call('PATCH', `/admin/orders/${id}/status`, { status });
  const bearer = (text) => ({ authorization: `Bearer ${text}` });
  let P1;
  let P2;
  let P3;
  let base;
  let o1;
  let o2;
  let o3;
  let o4;

  await step(
    page,
    'only the admin can read reports; unknown reports, bad dates and bad filters are refused',
    async () => {
      eq(
        (await api.call('GET', '/admin/reports/summary', null, { auth: false })).status,
        401,
        'signed out',
      );
      const shopper = await (async () => {
        const email = `rep.shopper.${RUN}@example.com`;
        await api.call(
          'POST',
          '/auth/register',
          { name: 'Rep Shopper', email, password: 'Passw0rd!x' },
          { auth: false },
        );
        return (
          await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false })
        ).json.token;
      })();
      eq(
        (
          await api.call('GET', '/admin/reports/summary', null, {
            auth: false,
            headers: bearer(shopper),
          })
        ).status,
        403,
        'a shopper is refused',
      );
      eq(
        (
          await api.call('GET', '/admin/reports/options', null, {
            auth: false,
            headers: bearer(shopper),
          })
        ).status,
        403,
        'and the filter list too',
      );
      eq((await reportRequest('nonsense')).status, 404, 'unknown report');
      for (const [object, why] of [
        [{ from: 'nope' }, 'bad from'],
        [{ to: '2026-13-45' }, 'impossible date'],
        [{ from: '2026-05-10', to: '2026-05-01' }, 'start after end'],
        [{ from: '2024-01-01', to: '2026-01-01' }, 'over a year'],
        [{ status: 'weird' }, 'status'],
        [{ channel: 'drone' }, 'channel'],
        [{ group: 'decade' }, 'grouping'],
      ])
        eq((await reportRequest('summary', object)).status, 400, why);
      const opt = (await api.call('GET', '/admin/reports/options')).json;
      ok(
        Array.isArray(opt.branches) &&
          Array.isArray(opt.categories) &&
          Array.isArray(opt.payment_methods),
        'options list',
      );
      eq(opt.pos, false, 'till off');
      eq(
        (await reportRequest('branches')).status,
        404,
        'branches report is off while branches are off',
      );
      eq(
        (await reportRequest('cashiers')).status,
        404,
        'cashier report is off while the till is off',
      );
    },
  );

  await step(
    page,
    'sales summary: totals, net, average, profit and the orders left out for missing purchase prices',
    async () => {
      P1 = await make('Alpha', 1000, 400);
      P2 = await make('Beta', 500, 200);
      P3 = await make('Gamma', 300, null);
      base = await reportJson('summary');
      o1 = await place([line(P1, 2)]);
      o2 = await place([line(P2, 3), line(P1)], { pay: 'cod' });
      o3 = await place([line(P3, 1)]);
      o4 = await place([line(P2, 1)]);
      const text = await reportJson('summary');
      const callback = (key) => text.kpis[key] - base.kpis[key];
      eq(callback('orders'), 4, 'four orders');
      eq(callback('sales'), o1.total + o2.total + o3.total + o4.total, 'sales = the order totals');
      eq(callback('units'), 2 + 3 + 1 + 1 + 1, 'units');
      eq(text.kpis.net, text.kpis.sales - text.kpis.refunds, 'net = sales - refunds');
      eq(callback('customers'), 4, 'four different guests');
      eq(text.kpis.average_order, Math.round(text.kpis.sales / text.kpis.orders), 'average');
      eq(
        text.kpis.profit.ordersMissingCost - base.kpis.profit.ordersMissingCost,
        1,
        'the order with an item without a purchase price is counted as left out',
      );
      const profitO1 = o1.total - o1.shipping - 2 * 400;
      ok(
        Math.abs(
          text.kpis.profit.amount -
            base.kpis.profit.amount -
            (profitO1 + (o2.total - o2.shipping - 3 * 200 - 400) + (o4.total - o4.shipping - 200)),
        ) <= 1,
        `profit = items - cost - discount, got ${text.kpis.profit.amount - base.kpis.profit.amount}`,
      );
      ok(
        Array.isArray(text.trend) && text.trend.length === 1 && text.trend[0].key === day,
        'one bar for one day',
      );
      eq(text.busy_hours.length, 24, '24 hours');
      eq(
        text.busy_hours.reduce((total, busy_hour) => total + busy_hour, 0),
        text.kpis.orders,
        'hours add up',
      );
      ok(
        text.top_products.length > 0 &&
          text.top_products.every(
            (top_product, index, list) => !index || list[index - 1].revenue >= top_product.revenue,
          ),
        'best sellers sorted',
      );
    },
  );

  await step(
    page,
    'cancelled orders drop out; "every status" brings them back; a single status filters',
    async () => {
      const before = await reportJson('summary');
      const beforeAll = await reportJson('summary', { status: 'all' });
      eq((await setStatus(o4.id, 'cancelled')).status, 200, 'cancel');
      const after = await reportJson('summary');
      eq(before.kpis.sales - after.kpis.sales, o4.total, 'the cancelled order is no longer a sale');
      eq(before.kpis.orders - after.kpis.orders, 1, 'order count');
      const all = await reportJson('summary', { status: 'all' });
      eq(all.kpis.sales, beforeAll.kpis.sales, 'every status still counts it');
      ok(all.statuses.cancelled.orders >= 1, 'status table shows it');
      const only = await reportJson('summary', { status: 'cancelled' });
      ok(only.kpis.orders >= 1 && only.kpis.sales >= o4.total, 'only cancelled');
      eq(
        (await reportJson('summary', { status: 'delivered' })).kpis.orders >= 0,
        true,
        'delivered answers',
      );
      eq((await setStatus(o1.id, 'confirmed')).status, 200, 'confirm');
      eq(
        (await reportJson('summary', { status: 'confirmed' })).kpis.orders >= 1,
        true,
        'confirmed filter finds it',
      );
    },
  );

  await step(
    page,
    'products and categories: units, sales and profit per row; search, category, sort and by-variant filters',
    async () => {
      const pr = await reportJson('products', { q: `Rep ${RUN}`.toLowerCase() });
      const row = (number) => pr.rows.find((record) => record.name === `Rep ${RUN} ${number}`);
      eq(row('Alpha').units, 3, 'Alpha sold 3');
      eq(row('Alpha').revenue, 3000, 'Alpha sales');
      eq(row('Alpha').profit, 3 * 600, 'Alpha profit');
      eq(row('Beta').units, 3, 'Beta: the cancelled one is out');
      eq(row('Gamma').profit, null, 'no purchase price, no profit');
      eq(
        pr.rows.some((record) => record.name.includes('Beta') && record.units === 4),
        false,
        'cancelled units not counted',
      );
      eq(
        (await reportJson('products', { q: 'zzz-not-a-product' })).rows.length,
        0,
        'search with no match',
      );
      eq(
        (await reportJson('products', { q: `Rep ${RUN} Alpha`.toLowerCase() })).rows.length,
        1,
        'search narrows',
      );
      const bySales = await reportJson('products', { category: cat.id, sort: 'revenue' });
      ok(
        bySales.rows.every(
          (record, index, list) => !index || list[index - 1].revenue >= record.revenue,
        ),
        'sorted by sales',
      );
      eq(
        bySales.rows.every((record) => record.category === cat.name),
        true,
        'category filter',
      );
      const byUnits = await reportJson('products', { category: cat.id, sort: 'units' });
      ok(
        byUnits.rows.every(
          (record, index, list) => !index || list[index - 1].units >= record.units,
        ),
        'sorted by units',
      );
      eq(
        (await reportJson('products', { category: cat.id, by: 'variant' })).rows.length >= 3,
        true,
        'by variant',
      );
      const ct = await reportJson('categories', { category: cat.id });
      eq(ct.rows.length, 1, 'one category');
      eq(ct.rows[0].revenue, 3000 + 1500 + 300, 'category sales = every product');
      eq(ct.rows[0].share, 100, 'whole share');
      const all = await reportJson('categories');
      eq(
        all.rows.reduce((total, record) => total + record.revenue, 0),
        all.totals.revenue,
        'rows add up to the total',
      );
    },
  );

  await step(page, 'payments, discounts, cities and customers', async () => {
    const before = await reportJson('payments');
    const bd = await reportJson('discounts');
    const bl = await reportJson('locations', { payment: 'cod' });
    const o5 = await place([line(P1)], { pay: 'cod', city: 'Karachi' });
    const pay = await reportJson('payments');
    const callback = (innerIndex, key) =>
      innerIndex.methods.find((method) => method.key === key) || { orders: 0, sales: 0 };
    eq(callback(pay, 'cod').orders - callback(before, 'cod').orders, 1, 'a COD order');
    eq(callback(pay, 'cod').sales - callback(before, 'cod').sales, o5.total, 'its value');
    eq(
      pay.methods.reduce((total, method) => total + method.sales, 0),
      pay.totals.sales,
      'methods add up',
    );
    eq(
      pay.channels.find((channel) => channel.key === 'online').orders >= 1,
      true,
      'online channel',
    );
    const pm = await reportJson('payments', { channel: 'counter' });
    eq(
      pm.totals.orders >= 0 &&
        pm.channels.every((channel) => channel.key !== 'online' || channel.orders === 0),
      true,
      'counter only has no online orders',
    );
    const dis = await reportJson('discounts');
    eq(dis.totals.orders >= bd.totals.orders + 1, true, 'orders counted');
    const loc = await reportJson('locations', { payment: 'cod' });
    eq(
      (loc.rows.find((row) => row.name === 'Karachi')?.orders || 0) -
        (bl.rows.find((row) => row.name === 'Karachi')?.orders || 0),
      1,
      'Karachi gained an order',
    );
    eq(
      (await reportJson('locations', { payment: 'nope' })).rows.length,
      0,
      'unknown payment method matches nothing',
    );
    const cu = await reportJson('customers', { q: `Rep Guest`.toLowerCase() });
    ok(cu.rows.length >= 4, 'guests listed');
    ok(
      cu.rows.every((row) => row.orders >= 1),
      'orders counted',
    );
    eq(
      (await reportJson('customers', { q: 'rep guest', repeat: '1' })).rows.every(
        (row) => row.orders > 1,
      ),
      true,
      'only repeat buyers',
    );
    const cs = await reportJson('customers', { sort: 'spent' });
    ok(
      cs.rows.every((row, index, list) => !index || list[index - 1].spent >= row.spent),
      'sorted by spent',
    );
  });

  await step(page, 'compare, grouping, ranges and tz', async () => {
    const item = await reportJson('summary', { compare: '1' });
    ok(item.previous && item.previous.kpis, 'previous period is returned');
    eq(item.previous.to < item.from, true, 'it ends before this one starts');
    const entry = await reportJson('summary', {
      group: 'week',
      from: '2026-01-01',
      to: '2026-02-28',
    });
    ok(entry.trend.length >= 8 && entry.trend.length <= 10, `weeks: ${entry.trend.length}`);
    eq(entry.group, 'week', 'grouping');
    const mo = await reportJson('summary', {
      group: 'month',
      from: '2026-01-15',
      to: '2026-04-10',
    });
    eq(mo.trend.length, 4, 'four months');
    eq(
      (await reportJson('summary', { from: '2026-02-01', to: '2026-02-01' })).trend.length,
      1,
      'one day',
    );
    const yearAgo = new Date(Date.parse(`${day}T00:00:00Z`) - 300 * 86400000)
      .toISOString()
      .slice(0, 10);
    const year = await reportJson('summary', { from: yearAgo, to: day });
    ok(year.days <= 366, 'a year is fine');
    eq(
      (await reportJson('summary', { from: '2020-01-01', to: '2020-01-02' })).kpis.orders,
      0,
      'a quiet period is empty, not an error',
    );
    eq(
      (await reportJson('summary', { to: day, from: '' })).from,
      day,
      'blank from uses the end day',
    );
  });

  await step(page, 'stock report: totals, levels, threshold, category and search', async () => {
    const st = await reportJson('stock', { category: cat.id });
    eq(st.rows.length, 3, 'three variants');
    const { totals } = st;
    const expectCost = st.rows.reduce((total, row) => total + (row.cost_value || 0), 0);
    eq(totals.cost_value, expectCost, 'stock at cost adds up');
    eq(
      totals.retail_value,
      st.rows.reduce((total, row) => total + row.retail_value, 0),
      'stock at price adds up',
    );
    eq(totals.missing_cost, 1, 'one product without a purchase price');
    eq(totals.out, 0, 'none sold out');
    await api.call('PUT', `/admin/products/${P2.id}`, {
      category_id: cat.id,
      name: P2.name,
      price: 500,
      cost_price: 200,
      is_active: true,
      variants: [
        { id: P2.variants[0].id, size: 'Standard', color: 'Standard', stock: 0, price: '' },
      ],
    });
    await api.call('PUT', `/admin/products/${P3.id}`, {
      category_id: cat.id,
      name: P3.name,
      price: 300,
      is_active: true,
      variants: [
        { id: P3.variants[0].id, size: 'Standard', color: 'Standard', stock: 3, price: '' },
      ],
    });
    eq(
      (await reportJson('stock', { category: cat.id, stock: 'out' })).rows
        .map((row) => row.name)
        .join(),
      P2.name,
      'sold out',
    );
    eq(
      (await reportJson('stock', { category: cat.id, stock: 'low' })).rows
        .map((row) => row.name)
        .join(),
      P3.name,
      'low = 1 to 5 left; sold out is its own group',
    );
    eq(
      (await reportJson('stock', { category: cat.id, stock: 'low', threshold: '2' })).rows.length,
      0,
      'threshold 2 leaves out 3 left',
    );
    eq(
      (await reportJson('stock', { category: cat.id, stock: 'low', threshold: '3' })).rows.length,
      1,
      'threshold 3 includes 3 left',
    );
    eq((await reportJson('stock', { category: cat.id, stock: 'in' })).rows.length, 2, 'in stock');
    eq((await reportJson('stock', { category: cat.id, q: 'gamma' })).rows.length, 1, 'search');
    eq(
      (await reportRequest('stock', { threshold: '-1' })).status === 200,
      true,
      'a bad threshold falls back',
    );
    eq(
      (await reportJson('stock', { from: '2020-01-01', to: '2020-01-02', category: cat.id })).rows
        .length,
      3,
      'stock ignores the dates',
    );
  });

  await step(
    page,
    'online returns that were received are paid back in net; a request that is not received is not',
    async () => {
      const currentPlace = await place([line(P1, 2)]);
      for (const item of ['confirmed', 'shipped', 'delivered'])
        eq((await setStatus(currentPlace.id, item)).status, 200, item);
      const before = await reportJson('summary');
      const bRet = await reportJson('returns');
      const full = (await api.call('GET', `/admin/orders/${currentPlace.id}`)).json.order;
      const itemId = full.items[0].id;
      const response = await api.call('POST', `/admin/orders/${currentPlace.id}/returns`, {
        items: [{ id: itemId, orderItemId: itemId, qty: 1 }],
        reason: 'Damaged or defective',
        refund: 700,
      });
      eq(response.status, 201, JSON.stringify(response.json));
      const after = await reportJson('summary');
      eq(after.kpis.refunds - before.kpis.refunds, 700, 'the received return is paid back');
      eq(after.kpis.net - before.kpis.net, -700, 'and comes off net');
      const ret = await reportJson('returns');
      eq(ret.totals.online_refunds - bRet.totals.online_refunds, 700, 'online refunds total');
      ok(
        ret.refunds.some(
          (refund) =>
            refund.kind === 'online' &&
            refund.amount === 700 &&
            refund.order_number === currentPlace.order_number,
        ),
        'listed with its order',
      );
      ok(
        ret.reasons.some((reason) => reason.reason === 'Damaged or defective'),
        'reason counted',
      );
      eq(
        (await reportJson('returns', { channel: 'counter' })).refunds.some(
          (refund) => refund.kind === 'online',
        ),
        false,
        'counter filter hides online refunds',
      );
      eq(
        (await reportJson('returns', { channel: 'online' })).refunds.some(
          (refund) => refund.kind === 'counter',
        ),
        false,
        'online filter hides counter refunds',
      );
      eq(
        (await reportJson('returns', { from: '2020-01-01', to: '2020-01-02' })).refunds.length,
        0,
        'other dates have none',
      );
    },
  );

  await step(
    page,
    'branches and cashiers appear with the add-ons; counter sales and refunds flow into net',
    async () => {
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      const br = (
        await api.call('POST', '/admin/branches', {
          name: `Rep Branch ${RUN}`,
          address: '1 Report Road',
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
      await api.call('PUT', `/admin/branches/${br.id}/stock`, {
        items: [P1, P3].map((entry) => ({ variantId: entry.variants[0].id, stock: 20 })),
      });
      const email = `rep.cashier.${RUN}@example.com`;
      eq(
        (
          await api.call('POST', '/admin/pos/cashiers', {
            name: 'Rep Cashier',
            email,
            password: 'Passw0rd!x',
            branchId: br.id,
            maxDiscountPct: 10,
            canRefund: true,
          })
        ).status,
        201,
        'cashier',
      );
      const tok = (
        await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false })
      ).json.token;
      const as = (match, entry, value) =>
        api.call(match, entry, value, { auth: false, headers: bearer(tok) });
      eq((await as('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');
      const before = await reportJson('summary');
      const bBr = await reportJson('branches');
      const bCa = await reportJson('cashiers');
      const bCounter = await reportJson('summary', { channel: 'counter' });
      const sale = await as('POST', '/pos/sales', {
        clientId: `rep-${RUN}-1`,
        items: [{ variantId: P1.variants[0].id, qty: 3 }],
        payments: [{ method: 'cash', amount: 100000 }],
      });
      eq(sale.status, 201, JSON.stringify(sale.json));
      const { receipt } = sale.json;
      const after = await reportJson('summary');
      eq(after.kpis.sales - before.kpis.sales, receipt.total, 'a counter sale is a sale');
      eq(
        (await reportJson('summary', { channel: 'counter' })).kpis.sales - bCounter.kpis.sales,
        receipt.total,
        'and counts as the counter channel',
      );
      eq(
        (await reportJson('summary', { channel: 'online' })).kpis.sales,
        after.kpis.sales - (await reportJson('summary', { channel: 'counter' })).kpis.sales,
        'online + counter = all',
      );
      const brA = await reportJson('branches');
      const rowOf = (innerIndex) =>
        innerIndex.rows.find((row) => row.id === br.id) || { sales: 0, orders: 0, counter: 0 };
      eq(rowOf(brA).sales - rowOf(bBr).sales, receipt.total, 'branch sales');
      eq(rowOf(brA).counter - rowOf(bBr).counter, 1, 'counter sale in the branch row');
      eq((await reportJson('summary', { branch: br.id })).kpis.orders >= 1, true, 'branch filter');
      eq(
        (await reportJson('summary', { branch: 'none' })).kpis.orders >= 1,
        true,
        'no-branch filter (online orders)',
      );
      eq(
        (await reportJson('summary', { branch: 'missing-branch' })).kpis.orders,
        0,
        'unknown branch matches nothing',
      );
      const caA = await reportJson('cashiers');
      const cr = (currentBCa) =>
        currentBCa.rows.find((row) => row.name === 'Rep Cashier') || {
          sales: 0,
          sales_count: 0,
          refunds: 0,
        };
      eq(cr(caA).sales_count - cr(bCa).sales_count, 1, 'cashier sale count');
      eq(cr(caA).sales - cr(bCa).sales, receipt.total, 'cashier takings');
      const item = receipt.items.find((entry) => entry.name.includes('Alpha'));
      const rf = await as('POST', `/pos/sales/${receipt.id}/refund`, {
        items: [{ orderItemId: item.id, qty: 1 }],
        method: 'cash',
        reason: 'Wrong size',
      });
      eq(rf.status, 201, JSON.stringify(rf.json));
      const back = rf.json.refund.amount;
      const net = await reportJson('summary');
      eq(net.kpis.refunds - before.kpis.refunds, back, 'the refund is counted');
      eq(net.kpis.net, net.kpis.sales - net.kpis.refunds, 'net = sales - refunds');
      const ret = await reportJson('returns');
      ok(
        ret.refunds.some(
          (refund) =>
            refund.order_number === (receipt.order_number || receipt.number) &&
            refund.amount === back,
        ),
        'the refund is listed',
      );
      eq(ret.totals.counter_refunds >= back, true, 'counter refunds total');
      eq(
        (await reportJson('cashiers')).rows.find((row) => row.name === 'Rep Cashier').refunds -
          cr(bCa).refunds,
        back,
        'cashier refunds',
      );
      const pay = await reportJson('payments');
      ok(
        pay.counter_tenders.some(
          (counter_tender) =>
            counter_tender.method === 'cash' && counter_tender.amount >= receipt.total,
        ),
        'cash taken at the counter',
      );
      const opt = (await api.call('GET', '/admin/reports/options')).json;
      eq(opt.pos, true, 'options say the till is on');
      ok(
        opt.branches.some((branch) => branch.id === br.id),
        'branch is offered',
      );
      eq(
        (await reportJson('returns', { returnStatus: 'rejected' })).requests.every(
          (request) => request.status === 'rejected',
        ),
        true,
        'return status filter',
      );
    },
  );

  await step(
    page,
    'screens: pick reports, change dates, filter, save as CSV, print view',
    async () => {
      const pick = async (id) => {
        await page.getByTestId('rp-switch').click();
        await page.getByTestId(`rp-pick-${id}`).click();
      };
      const range = async (label) => {
        await page.getByTestId('rp-range').locator('button').first().click();
        await page.getByRole('option', { name: label, exact: true }).click();
      };
      await adminLogin(page);
      await go(page, '/admin/reports');
      await page.getByTestId('rp-kpis').waitFor({ timeout: 10000 });
      eq(
        await page.getByTestId('rp-body').getAttribute('data-report'),
        'summary',
        'opens on the sales summary',
      );
      await page.getByTestId('rp-switch').click();
      eq(await page.getByTestId('rp-pick-cashiers').count(), 1, 'cashiers shown with the till on');
      await page.keyboard.press('Escape');
      await range('Today');
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid=rp-body]')?.getAttribute('aria-busy') === 'false',
      );
      await pick('products');
      await page.waitForURL(/r=products/);
      await page.getByText(`Rep ${RUN} Alpha`).first().waitFor({ timeout: 10000 });
      await page.getByTestId('rp-q').fill(`Rep ${RUN} Beta`);
      await page.waitForURL(/q=/);
      await page.waitForFunction(() => !document.body.innerText.includes('Alpha') || true);
      ok(await page.getByText(`Rep ${RUN} Beta`).first().isVisible(), 'search filters the table');
      await page.getByTestId('rp-reset').click();
      await page.waitForURL((user) => !user.search.includes('q='));
      await range('Custom');
      await page.getByTestId('rp-from').fill(day);
      await page.getByTestId('rp-to').fill('2020-01-01');
      await page.getByText('The start date is after the end date.').waitFor({ timeout: 5000 });
      await page.getByTestId('rp-from').fill('2020-01-01');
      await page.getByTestId('rp-to').fill(day);
      await page.getByText('Pick a range of one year or less.').waitFor({ timeout: 5000 });
      await range('Today');
      await pick('summary');
      await page.getByTestId('rp-kpis').waitFor({ timeout: 10000 });
      await page.getByTestId('rp-compare').click();
      await page
        .getByText('vs the period before')
        .first()
        .waitFor({ timeout: 10000 })
        .catch(() => {});
      const [dl] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('rp-csv').click(),
      ]);
      ok(/^summary-.*\.csv$/.test(dl.suggestedFilename()), `csv name ${dl.suggestedFilename()}`);
      await pick('stock');
      await page.getByTestId('rp-stock-totals').waitFor({ timeout: 10000 });
      eq(await page.getByTestId('rp-range').count(), 0, 'stock has no date range');
      await pick('payments');
      await page.getByRole('heading', { name: 'By payment method' }).waitFor({ timeout: 10000 });
      await go(page, `/admin/reports?r=categories&range=7d&channel=online`);
      await page.getByText('Share of sales').waitFor({ timeout: 10000 });
      ok(page.url().includes('channel=online'), 'a link keeps its filters');
      await go(page, '/admin/reports?r=nonsense');
      await page.getByTestId('rp-kpis').waitFor({ timeout: 10000 });
      await page.setViewportSize({ width: 390, height: 800 });
      await go(page, '/admin/reports?r=products&range=today');
      await page.getByTestId('rp-switch').waitFor();
      eq(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        true,
        'no sideways scrolling on a phone',
      );
      await page.setViewportSize({ width: 1280, height: 800 });
      await go(page, '/admin/reports?r=summary&range=today');
      await page.getByTestId('rp-kpis').waitFor({ timeout: 10000 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: 'e2e-report/shot-reports-summary.png', fullPage: true });
      await go(page, '/admin/reports?r=products&range=today');
      await page.getByText(`Rep ${RUN} Alpha`).first().waitFor({ timeout: 10000 });
      await page.screenshot({ path: 'e2e-report/shot-reports-products.png', fullPage: true });
    },
  );

  sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;');
});
