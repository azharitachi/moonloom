import { execFileSync } from 'node:child_process';
import { ADMIN, BASE, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

section('subscription', async (page, browser) => {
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
  const script = (...value) =>
    execFileSync(
      'node',
      ['scripts/subscription.mjs', ...value, '--local', `--persist-to=${STATE}`, '--yes'],
      { encoding: 'utf8' },
    );
  const SUPPORT = { email: 'help@e2e-support.test', phone: '+92 300 5550100' };
  const until = (days) => new Date(Date.now() + days * 86400000).toISOString();
  sql(
    `DELETE FROM subscription; INSERT INTO subscription (id, customer, plan, started_at, expires_at, support_email, support_phone, updated_at) VALUES (1, 'E2E Shop', 'Yearly', '${until(-10)}', '${until(5)}', '${SUPPORT.email}', '${SUPPORT.phone}', '${until(0)}');`,
  );

  await step(
    page,
    'admin always sees the validity date, with a renewal banner when it is near',
    async () => {
      await adminLogin(page);
      await page.waitForURL(/\/admin/);
      await page.locator('.sub-pill').first().waitFor();
      ok(
        /Valid until/.test(await page.locator('.sub-pill').first().innerText()),
        'pill should say "Valid until"',
      );
      await page.locator('.sub-banner').waitFor();
      await page.locator('.sub-banner').getByText(SUPPORT.email).waitFor();
    },
  );
  await step(page, 'extending with the script updates what the admin sees', async () => {
    script('extend', '--months=3');
    await page.reload();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.locator('.sub-pill').first().waitFor();
    eq(await page.locator('.sub-banner').count(), 0, 'banner after a long renewal');
    ok(
      /Valid until/.test(await page.locator('.sub-card').innerText()),
      'sidebar card shows the end time',
    );
  });
  await step(page, 'status and history are readable from the command line', async () => {
    ok(/ACTIVE/.test(script('status')), 'status should say ACTIVE');
    ok(/extend/.test(script('history')), 'history should list the extension');
  });
  await step(
    page,
    'an expired subscription: shoppers see "back soon" and never the reason',
    async () => {
      script('expire');
      const shop = await browser.newPage();
      await shop.goto(`${BASE}/`);
      await shop.waitForLoadState('networkidle').catch(() => {});
      await shop.getByRole('heading', { name: /right back/i }).waitFor();
      const text = (await shop.locator('body').innerText()).toLowerCase();
      ok(
        !/subscription|expired|renew|payment/.test(text),
        'the maintenance page must not give the real reason',
      );
      await shop.goto(`${BASE}/shop`);
      await shop.getByRole('heading', { name: /right back/i }).waitFor();
      await shop.close();
      const response = await api.call('GET', '/products?limit=5', null, { auth: false });
      eq(response.status, 503, 'public API while expired');
      eq(
        JSON.stringify(response.json).toLowerCase().includes('subscription'),
        false,
        'API must not mention the subscription to shoppers',
      );
    },
  );
  await step(
    page,
    'an expired subscription: the admin cannot sign in and is told who to contact',
    async () => {
      await go(page, '/admin/login');
      await page.evaluate(() => localStorage.clear()); // a brand-new sign-in, not an old session
      await go(page, '/admin/login');
      await page.locator('input[type=email]').fill(ADMIN.email);
      await page.locator('input[type=password]').fill(ADMIN.password);
      await page.keyboard.press('Enter');
      await page.locator('.sub-ended').waitFor();
      await page.locator('.sub-ended').getByText(SUPPORT.email).waitFor();
      await page.locator('.sub-ended').getByText(SUPPORT.phone).waitFor();
      ok(/login/.test(page.url()), 'must stay on the login page');
      const response = await api.call('GET', '/admin/products');
      eq(response.status, 403, 'admin API with a still-valid token');
      eq(response.json?.details?.code, 'subscription_expired', 'error code');
    },
  );
  await step(
    page,
    'an admin who was already signed in is signed out with the same explanation',
    async () => {
      script('extend', '--months=1');
      await adminLogin(page);
      await page.waitForURL(/\/admin$/);
      script('expire');
      // The page may already have noticed the ended subscription on its own and gone to the sign-in page,
      // so a missing link is fine: what counts is where the admin ends up.
      await page
        .getByRole('link', { name: 'Orders' })
        .first()
        .click({ timeout: 4000 })
        .catch(() => {});
      await page.waitForURL(/\/admin\/login/);
      await page.locator('.sub-ended').waitFor();
    },
  );
  await step(page, 'renewing brings the shop and the admin back without a redeploy', async () => {
    script('extend', '--months=1');
    await go(page, '/');
    await page.locator('header, .site-header, nav').first().waitFor();
    eq(
      await page.getByRole('heading', { name: /right back/i }).count(),
      0,
      'maintenance page after renewing',
    );
    await adminLogin(page);
    await page.waitForURL(/\/admin$/);
  });
  sql('DELETE FROM subscription;'); // the other sections do not run with a limit
});
