import { execFileSync } from 'node:child_process';
import { REPORT, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

section('fullstore', async (page, browser) => {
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
  await step(
    page,
    'the full-store workbook imports cleanly with branches, till, pharmacy and warehouses switched on',
    async () => {
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      sql(
        `DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      sql(
        `DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, 1, '${now()}');`,
      );
      sql(
        `DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      sql(
        `DELETE FROM store_fbr; INSERT INTO store_fbr (id, enabled, mode, updated_at) VALUES (1, 1, 'mock', '${now()}');`,
      );
      const { default: readXlsxFile } =
        await import('../../../web/node_modules/read-excel-file/node/index.js');
      const { sheetsToBody } = await import('../../../web/src/admin/lib/xlsxSheets.js');
      const body = sheetsToBody(await readXlsxFile('web/public/full-store.xlsx'));
      const response = await api.call('POST', '/admin/import', { mode: 'merge', sheets: body });
      eq(response.status, 200, JSON.stringify(response.json).slice(0, 800));
      ok(
        !(response.json.errors || []).length,
        `no errors: ${JSON.stringify(response.json.errors || []).slice(0, 400)}`,
      );
      const fb = (await api.call('GET', '/admin/fbr')).json;
      eq(fb.profiles[0]?.ntn, '1234567', 'FBR business imported');
      eq(fb.defaults.rate, '18%', 'FBR defaults imported');
      ok(
        fb.branches.some(
          (branch) => branch.name === 'Gulberg Branch' && branch.pos_id === '900001',
        ),
        'POS ID imported',
      );
      const tee = (await api.call('GET', '/admin/products?q=Classic Cotton Tee')).json.items[0];
      eq(
        (await api.call('GET', `/admin/fbr/products/${tee.id}`)).json.own?.hs_code,
        '6109.1000',
        'product HS code imported',
      );
      const item = (await api.call('GET', '/admin/warehouses')).json;
      const names = item.items.map((element) => element.name);
      ok(
        names.includes('Central Warehouse') && names.includes('North Warehouse'),
        `warehouses: ${names}`,
      );
      eq(
        item.items.find((element) => element.name === 'Central Warehouse').is_central,
        true,
        'central',
      );
      const lw = (
        await api.call(
          'POST',
          '/auth/login',
          { email: 'store.central@moonloom-mart.example', password: 'Store@123' },
          { auth: false },
        )
      ).json;
      eq(lw.user.role, 'warehouse', 'storekeeper role');
      const callback = (element) =>
        api.call('GET', element, null, {
          auth: false,
          headers: { authorization: `Bearer ${lw.token}` },
        });
      const st = (await callback('/stock/stock?limit=100')).json;
      ok(st.total >= 20, `the central warehouse holds ${st.total} products`);
      const dates = st.items.find((element) => element.name === 'Premium Dates 1kg');
      ok(dates && dates.has_expiry, 'dates are expiry-tracked');
      eq(dates.min_qty, 30, 'minimum from StockLevels');
      eq(dates.target_qty, 120, 'target');
      eq(
        dates.batches.reduce((total, batch) => total + batch.qty, 0),
        dates.stock,
        'batches add up',
      );
      const gb = (await api.call('GET', '/stock/locations')).json.items.find(
        (element) => element.name === 'Gulberg Branch',
      );
      const entry = (await api.call('GET', `/stock/stock?loc_type=branch&loc_id=${gb.id}&q=Dates`))
        .json.items[0];
      ok(entry.stock > 0, 'branch stock too');
      // the admin of a store with everything switched on: every section has its tabs
      const snap = async (name) => {
        if (process.env.E2E_SHOTS)
          await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` });
      };
      await adminLogin(page);
      await go(page, '/admin');
      await page.locator('.admin-nav').getByText('In-store').waitFor();
      await snap('admin-full-home');
      await go(page, '/admin/warehouses');
      await page.locator('.sec-tabs').getByText('Stock').waitFor();
      await snap('admin-full-places');
      await go(page, '/admin/pos');
      await page.locator('.sec-tabs').getByText('Prescriptions').waitFor();
      await snap('admin-full-instore');
    },
  );
  await step(
    page,
    'the warehouse manager from the workbook signs in and sees only their warehouse',
    async () => {
      const wp = await browser.newPage();
      await wp.setViewportSize({ width: 1280, height: 860 });
      try {
        await go(wp, '/login');
        await wp.locator('input[type=email]').fill('store.central@moonloom-mart.example');
        await wp.locator('input[type=password]').fill('Store@123');
        await wp.getByRole('button', { name: 'Log in' }).click();
        await wp.waitForURL(/\/warehouse/);
        await wp.getByTestId('stk-rows').waitFor();
        await wp.getByText('Central Warehouse').first().waitFor();
        await wp.screenshot({ path: `${REPORT}/fullstore-warehouse-stock.png`, fullPage: true });
        await wp.getByTestId('stk-levels-edit').waitFor();
        await wp.getByTestId('stk-receive-open').click();
        await wp.getByTestId('stk-receive').waitFor();
        await wp.screenshot({ path: `${REPORT}/fullstore-warehouse-receive.png` });
        await wp.keyboard.press('Escape');
        await wp
          .getByRole('link', { name: /^Expiry/ })
          .first()
          .click();
        await wp.getByTestId('stk-expiry').waitFor();
        await wp.screenshot({ path: `${REPORT}/fullstore-warehouse-expiry.png` });
        await wp
          .getByRole('link', { name: /^Transfers/ })
          .first()
          .click();
        await wp.getByTestId('stk-transfers').waitFor();
        await wp.screenshot({ path: `${REPORT}/fullstore-warehouse-transfers.png` });
        await wp.setViewportSize({ width: 390, height: 844 });
        await wp
          .getByRole('link', { name: /^Stock$/ })
          .first()
          .click();
        await wp.getByTestId('stk-rows').waitFor();
        await wp.screenshot({ path: `${REPORT}/fullstore-warehouse-phone.png` });
      } finally {
        await wp.close();
      }
    },
  );
  sql(`UPDATE store_warehouse SET enabled = 0;`);
});
