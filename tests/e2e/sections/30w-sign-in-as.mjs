import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { BASE, RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// "Sign in as": the owner works as their own people (only the kinds that are switched on); the Console opens the store as its admin
// with a one-time code. Both leave a trail, cannot be chained and cannot change the person's own sign-in details.
section('sign-in-as', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
  const run = (query, extra = []) =>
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
        ...extra,
        '--command',
        query,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
  const sql = (query) => run(`${query} UPDATE store_version SET n = n + 1 WHERE id = 1;`);
  const now = () => new Date().toISOString();
  const staffEmail = `maryam.${RUN}@example.com`;
  const rxEmail = `pharma.${RUN}@example.com`;
  let staffId = '';
  let rxId = '';
  const as = async (token, method, path, body) => {
    const saved = api.token;
    api.token = token;
    try {
      return await api.call(method, path, body);
    } finally {
      api.token = saved;
    }
  };

  await step(page, 'nobody to sign in as while the features are off', async () => {
    const out = await api.call('GET', '/admin/impersonate');
    eq(out.status, 200, 'the list loads');
    eq(out.json.groups.length, 0, 'no kind of login is on');
  });

  await step(
    page,
    'switch the team and prescriptions on, add a team member and a pharmacist',
    async () => {
      sql(
        `DELETE FROM store_team; INSERT INTO store_team (id, team_enabled, max_staff, updated_at) VALUES (1, 1, 5, '${now()}');
       DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled) VALUES (1, 1);`,
      );
      const added = await api.call('POST', '/admin/team/members', {
        name: 'Maryam Khan',
        email: staffEmail,
        permissions: ['orders.view'],
      });
      eq(added.status, 201, `team member added: ${JSON.stringify(added.json).slice(0, 160)}`);
      staffId = added.json.member.id;
      rxId = `rx-${RUN}`;
      sql(
        `INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES ('${rxId}', 'Dr Bilal', '${rxEmail}', 'x', 'pharmacist', '${now()}');
       INSERT INTO rx_staff (user_id, license_no) VALUES ('${rxId}', 'PH-1');`,
      );
      const groups = (await api.call('GET', '/admin/impersonate')).json.groups;
      eq(
        groups.map((group) => group.role).join(),
        'staff,pharmacist',
        'only the kinds that are on',
      );
      ok(
        groups[0].people.some((person) => person.id === staffId),
        'the team member is listed',
      );
      ok(
        groups[1].people.some((person) => person.id === rxId),
        'the pharmacist is listed',
      );
    },
  );

  await step(
    page,
    'signing in as a team member: their access, marked, logged, no chaining',
    async () => {
      const out = await api.call('POST', `/admin/impersonate/${staffId}`);
      eq(out.status, 200, `started: ${JSON.stringify(out.json).slice(0, 160)}`);
      eq(out.json.user.role, 'staff', 'they are staff');
      const token = out.json.token;
      const me = await as(token, 'GET', '/auth/me');
      eq(me.json.impersonating, 'the owner', 'the sign-in says who is behind it');
      eq(
        (await as(token, 'GET', '/admin/orders?limit=1')).status,
        200,
        'sees what they were allowed',
      );
      eq((await as(token, 'GET', '/admin/products?limit=1')).status, 403, 'and nothing more');
      eq((await as(token, 'GET', '/admin/team')).status, 403, 'not the team page');
      eq((await as(token, 'GET', '/admin/impersonate')).status, 403, 'cannot sign in as others');
      eq((await as(token, 'POST', `/admin/impersonate/${rxId}`)).status, 403, 'cannot chain');
      eq(
        (await as(token, 'PUT', '/account/password', { current: 'a', password: 'Abcdefg1' }))
          .status,
        403,
        'cannot change their password',
      );
      const trail = (await api.call('GET', '/admin/activity?limit=20')).json;
      const lines = JSON.stringify(trail);
      ok(/Signed in as Maryam Khan/.test(lines), 'the start is logged');
      eq((await api.call('POST', '/admin/impersonate/not-a-person')).status, 404, 'unknown person');
    },
  );

  await step(page, 'a team member whose access was removed cannot be signed in as', async () => {
    eq((await api.call('POST', `/admin/team/members/${staffId}/revoke`)).status, 200, 'revoked');
    eq((await api.call('POST', `/admin/impersonate/${staffId}`)).status, 403, 'refused');
    ok(
      !(await api.call('GET', '/admin/impersonate')).json.groups[0]?.people?.some(
        (person) => person.id === staffId,
      ),
      'and no longer listed',
    );
    await api.call('POST', `/admin/team/members/${staffId}/restore`);
  });

  await step(page, 'the owner uses the panel, sees the bar, and returns', async () => {
    await adminLogin(page);
    await go(page, '/admin/team');
    await page.getByTestId('team-signin-as').click();
    await page.getByTestId('signin-as').waitFor();
    await page.getByTestId('signin-as-staff').getByText('Maryam Khan').waitFor();
    await page.waitForTimeout(900);
    await page.screenshot({
      path: `${process.env.E2E_SHOTS || '/tmp'}/sign-in-as-panel.png`,
      animations: 'disabled',
    });
    await page.getByTestId('signin-as-go').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sign in as them' }).click();
    await page.getByTestId('imp-bar').waitFor();
    ok(
      /Maryam Khan/.test(await page.getByTestId('imp-bar').innerText()),
      'the bar names the person',
    );
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.E2E_SHOTS || '/tmp'}/sign-in-as-bar.png` });
    await page.getByTestId('imp-return').click();
    await page.waitForURL(/\/admin/);
    await page.getByTestId('signin-as-open').waitFor();
    eq(await page.getByTestId('imp-bar').count(), 0, 'back as the owner, no bar');
  });

  await step(page, 'the Console code: one use, two minutes, only for the store admin', async () => {
    const adminId = run("SELECT id FROM users WHERE role = 'admin' LIMIT 1;", ['--json']);
    const owner = JSON.parse(adminId)[0].results[0].id;
    const make = (code, minutes = 2, user = owner) =>
      sql(
        `INSERT INTO impersonation_codes (code_hash, user_id, by_label, expires_at) VALUES ('${createHash('sha256').update(code).digest('hex')}', '${user}', 'Support: sana@console', '${new Date(Date.now() + minutes * 60000).toISOString()}');`,
      );
    const good = `c${RUN}`.padEnd(48, 'a');
    make(good);
    const used = await api.call('POST', '/auth/impersonate', { code: good }, { auth: false });
    eq(used.status, 200, `exchanged: ${JSON.stringify(used.json).slice(0, 120)}`);
    eq(used.json.user.role, 'admin', 'as the store admin');
    eq(used.json.impersonating, 'Support: sana@console', 'marked');
    eq(
      (await api.call('POST', '/auth/impersonate', { code: good }, { auth: false })).status,
      401,
      'only once',
    );
    const late = `d${RUN}`.padEnd(48, 'b');
    make(late, -5);
    eq(
      (await api.call('POST', '/auth/impersonate', { code: late }, { auth: false })).status,
      401,
      'not after it expired',
    );
    eq(
      (await api.call('POST', '/auth/impersonate', { code: 'short' }, { auth: false })).status,
      401,
      'junk refused',
    );
    eq(
      (await as(used.json.token, 'GET', '/admin/impersonate')).status,
      403,
      'a Console sign-in cannot sign in as others either',
    );
    eq(
      (await as(used.json.token, 'GET', '/admin/orders?limit=1')).status,
      200,
      'but it is a full admin login',
    );
    // and the page the Console opens
    const ui = `e${RUN}`.padEnd(48, 'c');
    make(ui);
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(`${BASE}/admin/impersonate#code=${ui}`);
    await page.getByTestId('imp-bar').waitFor({ timeout: 10000 });
    ok(
      /Support: sana@console/.test(await page.getByTestId('imp-bar').innerText()),
      'the bar says who is behind it',
    );
    eq(await page.getByTestId('signin-as-open').count(), 0, 'no sign in as from inside it');
    await page.getByTestId('imp-return').click();
    await page.waitForURL(/\/admin\/login/);

    // a slow store (cold start, far database) must not make the page say it failed: it waits, then signs in
    const slow = `f${RUN}`.padEnd(48, 'd');
    make(slow);
    await page.evaluate(() => window.localStorage.clear());
    await page.route('**/auth/impersonate', async (route) => {
      await new Promise((done) => setTimeout(done, 2500));
      await route.continue();
    });
    await page.goto(`${BASE}/admin/impersonate#code=${slow}`);
    await page.waitForTimeout(1200);
    eq(
      await page.getByText('Could not open the admin').count(),
      0,
      'no failure message while the store is still answering',
    );
    await page.getByTestId('imp-bar').waitFor({ timeout: 15000 });
    await page.unroute('**/auth/impersonate');
    await page.getByTestId('imp-return').click();
    await page.waitForURL(/\/admin\/login/);
  });

  await step(page, 'tidy up', async () => {
    sql(
      `DELETE FROM users WHERE id = '${rxId}'; DELETE FROM store_rx; DELETE FROM store_team; DELETE FROM users WHERE role = 'staff'; DELETE FROM impersonation_codes;`,
    );
    eq((await api.call('GET', '/admin/impersonate')).json.groups.length, 0, 'back to nothing');
  });
});
