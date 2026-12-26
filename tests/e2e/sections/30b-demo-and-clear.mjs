import { execFileSync } from 'node:child_process';
import {
  ADMIN,
  BASE,
  REPORT,
  adminLogin,
  api,
  eq,
  go,
  ok,
  section,
  step,
  toastSeen,
} from '../harness.mjs';

section('demo-and-clear', async (page, browser) => {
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
  const now = new Date().toISOString();
  sql(
    `DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 1, 0, '${now}');`,
  );
  const login = async (email, password) =>
    (await api.call('POST', '/auth/login', { email, password }, { auth: false })).json?.token;
  const as = (token) => (method, path, body) =>
    api.call(method, path, body, { auth: false, headers: { authorization: `Bearer ${token}` } });

  await step(
    page,
    'the demo activity script fills every login: shoppers, cashiers, warehouses, no failed steps',
    async () => {
      let out = '';
      try {
        out = execFileSync(
          'node',
          [
            'scripts/demo-activity.mjs',
            `--url=${BASE}`,
            `--admin-email=${ADMIN.email}`,
            `--admin-password=${ADMIN.password}`,
          ],
          { encoding: 'utf8' },
        );
      } catch (error) {
        throw new Error(
          `demo script failed: ${String(error.stdout || error.message)
            .split('\n')
            .filter((part) => /✗|^ {6}/.test(part))
            .join(' ; ')}`,
          { cause: error },
        );
      }
      ok(/ 0 failed, /.test(out), out.split('\n').slice(-8).join(' | '));
      ok(
        /steps done/.test(out) && !/\d+ skipped/.test(out.replace(' 0 skipped', '')),
        'nothing skipped',
      );

      const orders = (await api.call('GET', '/admin/orders?limit=50')).json.items;
      const seen = new Set(orders.map((order) => order.status));
      for (const item of ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'])
        ok(seen.has(item), `an order is ${item}`);
      const cc = (await api.call('GET', '/admin/couriers')).json;
      eq(cc.accounts.filter((account) => account.enabled).length, 3, 'all three couriers are on');
      ok(
        cc.counts.active >= 3 &&
          cc.counts.failed >= 1 &&
          cc.counts.returns >= 1 &&
          cc.counts.cod_waiting >= 1,
        `courier parcels in every tab: ${JSON.stringify(cc.counts)}`,
      );
      const pharm = await login('pharmacist1@moonloom-mart.example', 'Pharma@123');
      const query = (await as(pharm)('GET', '/pharmacist/queue')).json;
      ok((query.items || []).length >= 2, `prescriptions waiting: ${(query.items || []).length}`);
      const central = await login('store.central@moonloom-mart.example', 'Store@123');
      const tr = (await as(central)('GET', '/stock/transfers?limit=50')).json.items;
      const states = new Set(tr.map((item) => item.status));
      for (const item of [
        'requested',
        'approved',
        'dispatched',
        'received',
        'rejected',
        'cancelled',
      ])
        ok(states.has(item), `a transfer is ${item}`);
      const wo = (await api.call('GET', '/stock/adjustments?limit=50')).json.items;
      const ws = new Set(wo.map((item) => item.status));
      for (const item of ['pending', 'approved', 'rejected'])
        ok(ws.has(item), `a write-off is ${item}`);
      const ayesha = await login('cashier1@moonloom-mart.example', 'Cashier@123');
      eq(
        (await as(ayesha)('GET', '/pos/shift')).json.shift.sales_count >= 6,
        true,
        'busy shift open',
      );
      const usman = await login('cashier6@moonloom-mart.example', 'Cashier@123');
      eq((await as(usman)('GET', '/pos/shift')).json.shift, null, 'an idle till');
    },
  );
  await step(
    page,
    'running the demo script twice is refused, so nothing doubles by accident',
    async () => {
      let failed = false;
      try {
        execFileSync(
          'node',
          [
            'scripts/demo-activity.mjs',
            `--url=${BASE}`,
            `--admin-email=${ADMIN.email}`,
            `--admin-password=${ADMIN.password}`,
          ],
          { stdio: 'pipe' },
        );
      } catch (error) {
        failed = /already here/.test(String(error.stderr));
      }
      ok(failed, 'a second run says the activity is already here');
    },
  );

  await step(page, 'each user type sees their own demo data (screens)', async () => {
    const shot = async (email, password, path, ready, name, urlRe) => {
      const currentPage = await browser.newPage();
      await currentPage.setViewportSize({ width: 1280, height: 860 });
      try {
        await go(currentPage, '/login');
        await currentPage.locator('input[type=email]').fill(email);
        await currentPage.locator('input[type=password]').fill(password);
        await currentPage.getByRole('button', { name: 'Log in' }).click();
        await currentPage.waitForURL(urlRe, { timeout: 30000 });
        if (path) await go(currentPage, path);
        await currentPage.getByText(ready).first().waitFor({ timeout: 15000 });
        await currentPage.waitForLoadState('networkidle').catch(() => {});
        await currentPage.waitForTimeout(800);
        await currentPage.screenshot({ path: `${REPORT}/demo-${name}.png`, fullPage: true });
      } finally {
        await currentPage.close();
      }
    };
    await shot(
      'manager.gulberg@moonloom-mart.example',
      'Manager@123',
      '',
      /Gulberg/i,
      'branch-manager',
      /\/branch/,
    );
    await shot(
      'pharmacist1@moonloom-mart.example',
      'Pharma@123',
      '',
      /Bilal Haider|Noor Fatima/,
      'pharmacist',
      /\/pharmacist/,
    );
    await shot(
      'sara.khan@moonloom-demo.example',
      'Customer@123',
      '/shopper',
      /ML-/,
      'customer-orders',
      /\/(shopper|$)/,
    );
    await shot(
      'store.central@moonloom-mart.example',
      'Store@123',
      '',
      /Central Warehouse/,
      'warehouse-manager',
      /\/warehouse/,
    );
  });

  await step(page, 'the new reports read the demo data (numbers and screens)', async () => {
    const iso = (date) => date.toISOString().slice(0, 10);
    const text = `from=${iso(new Date(Date.now() - 300 * 864e5))}&to=${iso(new Date(Date.now() + 864e5))}&tz=0`;
    const callback = async (id, extra = '') => {
      const response = await api.call('GET', `/admin/reports/${id}?${text}${extra}`);
      eq(response.status, 200, `${id}: ${JSON.stringify(response.json)}`);
      return response.json;
    };
    const when = await callback('when');
    eq(when.grid.length, 168, 'a week of hours');
    ok(when.totals.orders > 10 && when.best.hour, 'when: orders and a best hour');
    const nr = await callback('newreturning');
    ok(nr.totals.customers > 5, 'new vs returning: buyers counted');
    eq(nr.totals.new_customers + nr.totals.returning_customers, nr.totals.customers, 'they add up');
    const sh = await callback('shifts');
    ok(sh.totals.shifts >= 6 && sh.totals.closed >= 4, `shifts ${JSON.stringify(sh.totals)}`);
    ok(
      sh.totals.short >= 100 && sh.totals.over >= 50 && sh.totals.exact >= 1,
      'short, over and exact',
    );
    const wo = await callback('writeoffs');
    ok(wo.totals.count > 0 && wo.by_reason.length > 0, 'write-offs by reason');
    ok(wo.totals.pending_count >= 1, 'the pending write-off is counted apart');
    const tr = await callback('transfers');
    ok(
      tr.totals.count >= 4 && tr.by_status.some((item) => item.status === 'received'),
      'transfers',
    );
    const ex = await callback('expiry');
    eq(ex.bands.length, 5, 'five expiry bands');
    ok(ex.totals.at_risk_units > 0 && ex.rows.length > 0, 'stock close to its date');

    await adminLogin(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const id of ['when', 'newreturning', 'shifts', 'writeoffs', 'transfers', 'expiry']) {
      await go(page, `/admin/reports?r=${id}&range=year`);
      await page.waitForFunction(
        (result) => {
          const querySelector = document.querySelector('[data-testid=rp-body]');
          return (
            querySelector?.dataset.report === result &&
            querySelector.getAttribute('aria-busy') === 'false' &&
            querySelector.querySelector('.rp-card, .rp-tile')
          );
        },
        id,
        { timeout: 15000 },
      );
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${REPORT}/shot-report-${id}.png`, fullPage: true });
    }
    await go(page, '/admin/reports?r=when&range=year');
    await page.getByTestId('rp-heat').waitFor({ timeout: 10000 });

    // the switcher: search, keyboard, and it lists the new reports
    await page.getByTestId('rp-switch').click();
    await page.getByTestId('rp-picker').waitFor();
    for (const id of ['when', 'newreturning', 'shifts', 'writeoffs', 'transfers', 'expiry'])
      eq(await page.getByTestId(`rp-pick-${id}`).count(), 1, `${id} is in the list`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${REPORT}/shot-report-switcher.png` });
    await page.keyboard.type('expiry risk');
    eq(await page.getByTestId('rp-pick-when').count(), 0, 'search narrows the list');
    await page.waitForTimeout(250);
    await page.keyboard.press('Enter');
    await page.waitForURL(/r=expiry/, { timeout: 5000 }).catch(async () => {
      await page.getByTestId('rp-pick-expiry').click(); // Enter is covered in the reports section; do not let timing fail this one
      await page.waitForURL(/r=expiry/);
    });
    await page.getByTestId('rp-switch').click();
    await page.keyboard.type('zzzz');
    await page.getByText('No report matches').waitFor();
    await page.keyboard.press('Escape');
    eq(await page.getByTestId('rp-picker').count(), 0, 'Esc closes the list');

    // filters live in a side panel and show up as chips
    await go(page, '/admin/reports?r=products&range=year');
    await page.getByTestId('rp-filters-btn').click();
    await page.getByTestId('rp-f-channel').waitFor();
    await page.getByTestId('rp-f-channel').locator('button').first().click();
    await page.getByRole('option', { name: 'Counter only' }).click();
    await page.getByTestId('rp-drawer-done').click();
    await page.getByTestId('rp-chip-channel').waitFor();
    eq(await page.getByTestId('rp-filter-count').textContent(), '1', 'badge counts the filter');
    await page.getByTestId('rp-chip-channel').click();
    await page.waitForURL((user) => !user.search.includes('channel='));
    eq(await page.getByTestId('rp-chip-channel').count(), 0, 'chip removes the filter');
    await page.setViewportSize({ width: 390, height: 800 });
    await go(page, '/admin/reports?r=when&range=year');
    await page.getByTestId('rp-heat').waitFor({ timeout: 10000 });
    eq(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      true,
      'no sideways scrolling on a phone',
    );
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  await step(
    page,
    'the Write-offs tab counts what is waiting at the place you are looking at',
    async () => {
      const me = (await api.call('GET', '/stock/me')).json;
      const by = me.pending_by_place;
      eq(
        Object.values(by).reduce((total, item) => total + item, 0),
        me.pending_writeoffs,
        'the places add up to the total',
      );
      const [id, number] = Object.entries(by)[0];
      const place = me.locations.find((location) => location.id === id);
      const other = me.locations.find((location) => location.active && !by[location.id]);
      await adminLogin(page);
      await go(page, '/admin/stock');
      await page.getByTestId('stk-workspace').waitFor({ timeout: 15000 });
      const pickPlace = async (name) => {
        await page.locator('.stk-bar').first().locator('button').first().click();
        await page.getByRole('option', { name: new RegExp(`^${name}`) }).click();
      };
      await pickPlace(place.name);
      await page
        .getByRole('button', { name: new RegExp(`^Write-offs & counts \\(${number}\\)`) })
        .waitFor({ timeout: 10000 });
      if (other) {
        await pickPlace(other.name);
        await page
          .getByRole('button', { name: /^Write-offs & counts$/ })
          .waitFor({ timeout: 10000 });
      }
    },
  );

  await step(
    page,
    'Clear all store data: locked until you type delete, then the shop is empty',
    async () => {
      eq(
        (await api.call('POST', '/admin/clear-data', { confirm: 'nope' })).status,
        400,
        'the server checks the word',
      );
      eq((await api.call('POST', '/admin/clear-data', {})).status, 400, 'no word, no clear');
      const before = (await api.call('GET', '/admin/clear-data')).json.would_delete;
      ok(before.products > 20 && before.orders > 15 && before.staff >= 10, JSON.stringify(before));
      await adminLogin(page);
      await go(page, '/admin/settings');
      await page.getByTestId('danger-zone').waitFor();
      await page.getByTestId('clear-open').click();
      await page.getByTestId('clear-panel').waitFor();
      await page.getByText('What will be deleted').waitFor();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${REPORT}/clear-data-panel.png` });
      const btn = page.getByTestId('clear-confirm');
      eq(await btn.isDisabled(), true, 'locked at first');
      await page.getByTestId('clear-word').fill('delet');
      eq(await btn.isDisabled(), true, 'still locked');
      await page.getByTestId('clear-word').fill('DELETE');
      eq(await btn.isDisabled(), false, 'unlocked by the word');
      await btn.click();
      await toastSeen(page, 'All store data cleared');
      const after = (await api.call('GET', '/admin/clear-data')).json.would_delete;
      for (const [key, value] of Object.entries(after)) eq(value, 0, `${key} cleared`);
      eq((await api.call('GET', '/admin/products?limit=5')).json.items.length, 0, 'no products');
      eq((await api.call('GET', '/admin/customers')).json.items.length, 0, 'no customers');
      eq((await api.call('GET', '/admin/orders')).json.items.length, 0, 'no orders');
      eq(
        await login('cashier1@moonloom-mart.example', 'Cashier@123'),
        undefined,
        'cashier login is gone',
      );
      eq(
        await login('sara.khan@moonloom-demo.example', 'Customer@123'),
        undefined,
        'customer login is gone',
      );
      ok(await login(ADMIN.email, ADMIN.password), 'the admin can still sign in');
      const text = (await api.call('GET', '/settings?parts=all')).json;
      eq(text.pos && text.branches && text.warehouses, true, 'the add-ons are still on');
      eq((await api.call('GET', '/admin/warehouses')).json.items.length, 0, 'no warehouses');
    },
  );

  await step(
    page,
    'after clearing, the full-store workbook imports again and the shop works',
    async () => {
      const { default: readXlsxFile } =
        await import('../../../web/node_modules/read-excel-file/node/index.js');
      const { sheetsToBody } = await import('../../../web/src/admin/lib/xlsxSheets.js');
      const body = sheetsToBody(await readXlsxFile('web/public/full-store.xlsx'));
      const response = await api.call('POST', '/admin/import', { mode: 'merge', sheets: body });
      eq(response.status, 200, JSON.stringify(response.json).slice(0, 600));
      ok(
        !(response.json.errors || []).length,
        JSON.stringify(response.json.errors || []).slice(0, 300),
      );
      ok((await api.call('GET', '/admin/products?limit=5')).json.total > 20, 'products are back');
      ok(await login('cashier1@moonloom-mart.example', 'Cashier@123'), 'cashier login is back');
    },
  );
  sql(`UPDATE store_warehouse SET enabled = 0;`);
});
