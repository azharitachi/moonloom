import { execFileSync } from 'node:child_process';
import { BASE, api, eq, ok, section, step } from '../harness.mjs';

// The daily cap on shopper traffic (set from the Console, kept in store_request_limit).
section('requests', async (page) => {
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
  const cap = (number) =>
    sql(
      `DELETE FROM request_counts; DELETE FROM store_request_limit;${number ? ` INSERT INTO store_request_limit (id, max_per_day, updated_at) VALUES (1, ${number}, '${new Date().toISOString()}');` : ''}`,
    );
  const shop = () => api.call('GET', '/products?limit=1', null, { auth: false });
  const raw = async (path) =>
    fetch(`${BASE}/api${path}`, { headers: { origin: BASE, 'x-app-token': await api.appToken() } });

  await step(null, 'with no cap set the shop serves as many requests as come', async () => {
    cap(0);
    for (let index = 0; index < 15; index++) eq((await shop()).status, 200, `request ${index + 1}`);
  });

  await step(
    null,
    'with a cap of 5 the sixth shopper request is refused, with a clear message',
    async () => {
      cap(5);
      for (let index = 1; index <= 5; index++)
        eq((await shop()).status, 200, `request ${index} is inside the cap`);
      const over = await shop();
      eq(over.status, 429, 'the sixth is refused');
      eq(over.json.details?.code, 'daily_limit', 'error code');
      ok(/try again tomorrow/i.test(over.json.error), over.json.error);
      ok(
        !/plan|support|subscription/i.test(over.json.error),
        'shoppers are not shown plan details',
      );
      const currentRaw = await raw('/products?limit=1');
      eq(currentRaw.status, 429, 'still refused');
      const wait = Number(currentRaw.headers.get('retry-after'));
      ok(wait >= 60 && wait <= 86400, `Retry-After says when to come back (${wait}s)`);
    },
  );

  await step(
    null,
    'the owner and the rest of the shop keep working while the cap is reached',
    async () => {
      eq(
        (await api.call('GET', '/settings?parts=shop', null, { auth: false })).status,
        200,
        'settings',
      );
      eq((await api.call('GET', '/admin/limits')).status, 200, 'admin screens');
      eq((await api.call('GET', '/admin/products?limit=1')).status, 200, 'admin lists');
      eq(
        (await api.call('GET', '/products?limit=1')).status,
        200,
        'a signed-in staff member is not counted',
      );
      const pay = await fetch(`${BASE}/api/payments/jazzcash/return`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ pp_TxnRefNo: 'none' }),
      });
      eq(pay.status, 303, 'payment callbacks are never blocked');
    },
  );

  await step(
    page,
    'a shopper who hits the cap sees a friendly page, not a broken shop',
    async () => {
      await page.goto(`${BASE}/`);
      await page.evaluate(() => localStorage.clear()); // a shopper, not signed in as staff (staff are never counted)
      await page.goto(`${BASE}/shop`);
      await page.locator('[data-testid=busy-page]').waitFor({ timeout: 15000 });
      const text = await page.locator('[data-testid=busy-page]').innerText();
      ok(/very busy today/i.test(text) && /tomorrow/i.test(text), 'says come back tomorrow');
      ok(!/plan|limit|subscription|support|quota/i.test(text), 'no plan or limit details');
      await page.screenshot({ path: 'e2e-report/shot-busy-page.png' });
      await page.getByRole('button', { name: 'Check again' }).click();
      await page.getByText('Still closed for today').waitFor({ timeout: 8000 });
      await page.goto(`${BASE}/admin/login`); // the admin area is never replaced by this page
      await page
        .locator('input[type=password]')
        .first()
        .waitFor({ state: 'visible', timeout: 15000 });
      eq(await page.locator('[data-testid=busy-page]').count(), 0, 'admin sign-in still opens');
    },
  );

  await step(null, 'the owner cannot raise the cap from the admin', async () => {
    for (const [match, path, body] of [
      ['PUT', '/admin/limits', { requestsPerDay: 0, maxRequestsPerDay: 0 }],
      ['POST', '/admin/limits', { maxRequestsPerDay: 0 }],
      ['PUT', '/admin/settings', { max_per_day: 0 }],
    ])
      await api.call(match, path, body);
    eq((await shop()).status, 429, 'still capped');
  });

  await step(
    null,
    'raising the cap from the Console lets shoppers in again; removing it lifts it',
    async () => {
      cap(8);
      eq((await shop()).status, 200, 'inside the new cap');
      cap(0);
      for (let index = 0; index < 12; index++)
        eq((await shop()).status, 200, `uncapped request ${index + 1}`);
      await page.goto(`${BASE}/shop`);
      await page.locator('h1, [data-testid=product-card]').first().waitFor({ timeout: 15000 });
      eq(await page.locator('[data-testid=busy-page]').count(), 0, 'the shop is back for shoppers');
    },
  );

  cap(0); // the other sections run without a cap
});
