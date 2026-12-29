import { execFileSync } from 'node:child_process';
import { adminLogin, go, ok, section, step } from '../harness.mjs';

// Side panels open with what is needed and fold the supporting fields. Runs in its own browser context,
// without the "show all details" flag the other sections switch on.
section('folded-forms', async (_page, browser) => {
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
  // branches and warehouses are off for a plain store: switch them on for this section only
  sql(
    `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 99, '${now}'); UPDATE store_integrations SET couriers_enabled = 1, couriers_allowed = '' WHERE id = 1; DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 1, 99, '${now}');`,
  );
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const shots = process.env.E2E_SHOTS;
  const shot = async (file) => {
    if (shots) await page.screenshot({ path: `${shots}/${file}.png` });
  };
  const fold = (title) => page.locator(`[data-more="${title}"]`);
  const open = async (title) =>
    (await fold(title).getByTestId('more-toggle').getAttribute('aria-expanded')) === 'true';
  try {
    await adminLogin(page);
    await step(
      page,
      'a new branch asks for the name, address and pin, and folds the rest',
      async () => {
        await go(page, '/admin/branches');
        await page
          .getByRole('button', { name: /Add branch/ })
          .first()
          .click();
        await page.getByLabel('Branch name').waitFor();
        for (const title of ['Contact and opening hours', 'Status'])
          ok(!(await open(title)), `${title} should start folded`);
        await fold('Contact and opening hours').getByTestId('more-toggle').click();
        await page.getByLabel('Opening hours').waitFor();
        await shot('folded-branch');
      },
    );
    await step(page, 'a new warehouse folds code, address, phone and status', async () => {
      await go(page, '/admin/warehouses');
      await page
        .getByRole('button', { name: /Add warehouse/ })
        .first()
        .click();
      await page.getByTestId('wh-name').waitFor();
      ok(!(await open('Code, address, phone and status')), 'should start folded');
      await shot('folded-warehouse');
    });
    await step(page, 'a courier panel folds pickup details and the default switch', async () => {
      await go(page, '/admin/couriers?tab=setup');
      await page.locator('[data-testid=courier-setup-leopards]').click();
      await page.getByTestId('courier-save').waitFor();
      ok(!(await open('More options')), 'more options should start folded');
      await shot('folded-courier');
    });
  } finally {
    await context.close();
    sql(
      'DELETE FROM store_fulfilment; DELETE FROM store_warehouse; UPDATE store_integrations SET couriers_enabled = 0 WHERE id = 1;',
    );
  }
});
