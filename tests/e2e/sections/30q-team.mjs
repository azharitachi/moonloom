import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { ADMIN, BASE, RUN, api, eq, field, go, ok, section, step, toastSeen } from '../harness.mjs';

// The team: the owner adds staff, each gets an emailed login and only the permissions ticked for them. Revoking works at once.
// Set E2E_SHOTS=<folder> to also save screenshots of the screens.
section('team', async (page) => {
  const STATE = process.env.E2E_STATE;
  const MAIL = process.env.E2E_MAIL;
  if (!STATE || !MAIL) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database and read emails)',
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
  const shots = process.env.E2E_SHOTS;
  if (shots) mkdirSync(shots, { recursive: true });
  const shot = async (name, target = page) => {
    if (shots) await target.screenshot({ path: `${shots}/${name}.png` });
  };
  const mails = async () => (await fetch(`${MAIL}/_sent`)).json();
  const inviteMail = async (to) => {
    for (let index = 0; index < 40; index++) {
      const found = (await mails()).filter(
        (item) => item.to.includes(to) && /team/i.test(item.subject),
      );
      if (found.length) return found[found.length - 1];
      await page.waitForTimeout(250);
    }
    return null;
  };
  const staffEmail = `maryam.${RUN}@example.com`;
  const PASSWORD = 'Staff-pass-12';
  let member;
  let staffToken;
  const asStaff = async (method, path, body) => {
    const saved = api.token;
    api.token = staffToken;
    try {
      return await api.call(method, path, body);
    } finally {
      api.token = saved;
    }
  };

  await step(page, 'with the team off, nothing can be added', async () => {
    const response = await api.call('GET', '/admin/team');
    eq(response.status, 200, 'page loads');
    eq(response.json.enabled, false, 'off');
    eq(
      (await api.call('POST', '/admin/team/members', { name: 'X', email: staffEmail })).status,
      404,
      'cannot add while off',
    );
    await go(page, '/admin/login');
    await page.locator('input[type=email]').fill(ADMIN.email);
    await page.locator('input[type=password]').fill(ADMIN.password);
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/admin/login'));
    await go(page, '/admin/team');
    await page.getByText('Team logins are not switched on for this store').waitFor();
    await shot('01-team-off');
  });

  await step(page, 'the owner switches the team on (2 staff)', async () => {
    sql(
      `DELETE FROM store_team; INSERT INTO store_team (id, team_enabled, max_staff, updated_at) VALUES (1, 1, 2, '${now()}');`,
    );
    const response = (await api.call('GET', '/admin/team')).json;
    eq(response.enabled, true, 'on');
    eq(response.limit, 2, 'limit');
    ok(
      response.areas.some((area) => area.key === 'products'),
      'permissions are listed',
    );
  });

  await step(
    page,
    'the owner adds a staff member in the sidebar and the login is emailed',
    async () => {
      await go(page, '/admin/login');
      await page.locator('input[type=email]').fill(ADMIN.email);
      await page.locator('input[type=password]').fill(ADMIN.password);
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => !url.pathname.startsWith('/admin/login'));
      await go(page, '/admin/team');
      await page.getByText('No staff yet').waitFor();
      await shot('02-team-empty');
      await page.getByTestId('add-staff').click();
      await page.getByRole('dialog').getByLabel('Name').fill('Maryam Khan');
      await page
        .getByRole('dialog')
        .getByLabel(/^Email/)
        .fill(staffEmail);
      await shot('03-add-staff');
      await page.getByTestId('save-staff').click();
      await toastSeen(page, `Login details emailed to ${staffEmail}`);
      await page.getByText('Permissions for Maryam Khan').waitFor(); // next: choose what she may do
      const list = (await api.call('GET', '/admin/team')).json.members;
      eq(list.length, 1, 'one staff member');
      member = list[0];
      eq(member.status, 'invited', 'waiting for a password');
      eq(member.permissions.length, 0, 'nothing allowed yet');
    },
  );

  await step(
    page,
    'the permissions sidebar saves what she may do (granular product edits)',
    async () => {
      const dialog = page.getByRole('dialog');
      const tick = async (area, label) =>
        dialog
          .locator(`fieldset[data-area="${area}"]`)
          .getByRole('switch', { name: `${area === 'products' ? 'Products' : 'Orders'}: ${label}` })
          .click();
      await tick('orders', 'View');
      await tick('products', 'Update prices'); // also turns "View" on
      await shot('04-permissions');
      await dialog.getByTestId('save-permissions').click();
      await toastSeen(page, 'Permissions saved');
      const saved = (await api.call('GET', '/admin/team')).json.members[0];
      eq(
        saved.permissions.sort().join(),
        'orders.view,products.edit_prices,products.view',
        'saved',
      );
      await shot('05-team-list');
    },
  );

  await step(
    page,
    'the invitation email lets her choose a password; the old one never worked',
    async () => {
      const first = await inviteMail(staffEmail);
      ok(first, 'no invitation email arrived');
      // a new invitation only after the first one has run out (48 hours)
      const early = await api.call('POST', `/admin/team/members/${member.id}/invite`);
      eq(early.status, 400, 'too early to send another');
      sql("UPDATE password_resets SET expires_at = '2020-01-01T00:00:00.000Z';");
      eq(
        (await api.call('GET', '/admin/team')).json.members[0].status,
        'expired',
        'the unused invitation expired',
      );
      await go(page, '/admin/team');
      await page.getByText('Invite expired').waitFor();
      await shot('05b-invite-expired');
      await page.getByRole('button', { name: 'Resend invite' }).click();
      await page.getByText('Invited', { exact: true }).waitFor();
      let mail = null;
      for (let index = 0; index < 40 && !mail; index++) {
        const found = (await mails()).filter(
          (item) => item.to.includes(staffEmail) && /team/i.test(item.subject),
        );
        if (found.length > 1) mail = found[found.length - 1];
        else await page.waitForTimeout(250);
      }
      ok(mail && mail.text !== first.text, 'a new invitation arrived');
      ok(/48 hours/.test(mail.text), 'the email says it lasts 48 hours');
      const link = (mail.text.match(/https?:\/\/\S+token=[0-9a-f]+/) || [])[0];
      ok(link && link.includes('/admin/reset-password?token='), `link: ${link}`);
      ok(mail.text.includes(staffEmail), 'the email says which address to sign in with');
      eq(
        (
          await api.call(
            'POST',
            '/auth/login',
            { email: staffEmail, password: 'guess-1234' },
            { auth: false },
          )
        ).status,
        401,
        'no password before choosing',
      );
      const other = await page.context().newPage();
      await other.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
      await other.locator('input[type=password]').nth(0).fill(PASSWORD);
      await other.locator('input[type=password]').nth(1).fill(PASSWORD);
      await other.getByRole('button', { name: 'Save new password' }).click();
      await other.getByText('Password changed').waitFor();
      await other.close();
      const response = await api.call(
        'POST',
        '/auth/login',
        { email: staffEmail, password: PASSWORD },
        { auth: false },
      );
      eq(response.status, 200, 'she can sign in');
      eq(response.json.user.role, 'staff', 'role');
      eq((await api.call('GET', '/admin/team')).json.members[0].status, 'active', 'now active');
      eq(
        (await api.call('POST', `/admin/team/members/${member.id}/invite`)).status,
        400,
        'no invitation for someone who already has a password',
      );
      staffToken = response.json.token;
    },
  );

  await step(page, 'the server lets her do only what was ticked', async () => {
    const access = (await asStaff('GET', '/admin/access')).json;
    eq(access.owner, false, 'not the owner');
    eq(
      access.permissions.sort().join(),
      'orders.view,products.edit_prices,products.view',
      'her permissions',
    );
    eq((await asStaff('GET', '/admin/orders')).status, 200, 'may view orders');
    eq((await asStaff('GET', '/admin/team')).status, 403, 'not the team page');
    for (const path of ['/admin/payments', '/admin/tax', '/admin/pos', '/admin/clear-data'])
      eq((await asStaff('GET', path)).status, 403, `${path} is for the owner`);
    eq((await asStaff('GET', '/admin/customers')).status, 403, 'customers were not ticked');
    eq((await asStaff('GET', '/admin/settings')).status, 403, 'settings were not ticked');
    eq(
      (
        await asStaff('POST', '/admin/team/members', {
          name: 'Eve',
          email: `eve.${RUN}@example.com`,
        })
      ).status,
      403,
      'cannot add staff',
    );
    eq(
      (await asStaff('GET', '/admin/subscription')).status,
      200,
      'the plan banner works for everyone',
    );
  });

  let product;
  const body = (changes = {}) => ({
    ...product,
    upcoming: false,
    ...changes,
    variants: (changes.variants || product.variants).map((variant) => ({ ...variant })),
  });
  await step(page, 'product saves are checked field by field', async () => {
    const category = (await api.call('POST', '/admin/categories', { name: `Team ${RUN}` })).json
      .category;
    ok(category?.id, 'a category to put the product in');
    const made = await api.call('POST', '/admin/products', {
      name: `Team kurta ${RUN}`,
      category_id: category.id,
      price: 1000,
      cost_price: 600,
      is_active: 1,
      variants: [
        { size: 'M', color: 'Red', stock: 5 },
        { size: 'L', color: 'Red', stock: 2, price: 1200 },
      ],
    });
    eq(made.status, 201, JSON.stringify(made.json));
    product = (await api.call('GET', `/admin/products/${made.json.product.id}`)).json.product;
    const put = (changes) => asStaff('PUT', `/admin/products/${product.id}`, body(changes));
    eq(
      (await put({})).status,
      200,
      `saving with no change: ${JSON.stringify((await put({})).json)}`,
    );
    const price = await put({ price: product.price + 100 });
    eq(price.status, 200, `a new price is allowed: ${JSON.stringify(price.json)}`);
    eq(price.json.product.price, product.price + 100, 'price saved');
    const named = await put({ name: `${product.name} renamed` });
    eq(named.status, 403, 'a new name is not');
    ok(
      /details/i.test(named.json.error || named.json.message || ''),
      `message: ${JSON.stringify(named.json)}`,
    );
    const stock = await put({
      variants: product.variants.map((variant, index) =>
        index ? variant : { ...variant, stock: variant.stock + 5 },
      ),
    });
    eq(stock.status, 403, 'stock is not');
    const added = await put({
      variants: [...product.variants, { size: 'XXL', color: 'Teal', stock: 0, price: null }],
    });
    eq(added.status, 403, 'a new variant is not');
    eq(
      (await asStaff('POST', '/admin/products', body({ name: `New ${RUN}`, id: undefined })))
        .status,
      403,
      'adding a product is not',
    );
    eq((await asStaff('DELETE', `/admin/products/${product.id}`)).status, 403, 'deleting is not');
    eq(
      (
        await asStaff('POST', '/admin/products/prices?dry=1', {
          changes: [{ product_id: product.id, price: product.price + 1 }],
        })
      ).status,
      200,
      'the bulk price page is allowed',
    );
    const after = (await api.call('GET', `/admin/products/${product.id}`)).json.product;
    eq(after.name, product.name, 'name unchanged');
    eq(after.price, product.price + 100, 'price changed');
    product = after;
  });

  await step(page, 'she signs in on the admin page and sees only her pages', async () => {
    // her own browser window: the sign-in is kept per browser, so it must not replace the owner's
    const window = await page
      .context()
      .browser()
      .newContext({ viewport: { width: 1280, height: 800 } });
    const other = await window.newPage();
    await go(other, '/admin/login');
    await other.locator('input[type=email]').fill(staffEmail);
    await other.locator('input[type=password]').fill(PASSWORD);
    await other.keyboard.press('Enter');
    await other.waitForURL(
      (url) => url.pathname.startsWith('/admin') && !url.pathname.startsWith('/admin/login'),
      { timeout: 10000 },
    );
    const nav = other.locator('.admin-nav');
    await nav.getByRole('link', { name: 'Orders' }).waitFor();
    await nav.getByRole('link', { name: 'Products' }).waitFor();
    eq(await nav.getByRole('link', { name: 'Home' }).count(), 0, 'no reports: no Dashboard item');
    await other.waitForURL((url) => url.pathname === '/admin/orders', { timeout: 10000 });
    ok(true, 'she lands on the first page she may open (Orders)');
    for (const hidden of ['Payments', 'Team', 'Settings', 'Customers', 'Till'])
      eq(await nav.getByRole('link', { name: hidden }).count(), 0, `${hidden} is hidden`);
    await shot('06-staff-sidebar', other);
    await go(other, '/admin/team');
    await other.getByText('You do not have access to this page').waitFor();
    await go(other, `/admin/products/${product.id}`);
    await other.getByText('Some parts are locked for you').waitFor();
    ok(await field(other, 'Product name').locator('input').isDisabled(), 'name is locked');
    ok(
      !(await field(other, 'Selling price').locator('input').isDisabled()),
      'price can be changed',
    );
    await shot('07-staff-product-locked', other);
    await window.close();
  });

  await step(page, 'the owner widens her permissions: variants and stock', async () => {
    await go(page, '/admin/team');
    const row = page.getByTestId('staff-row').filter({ hasText: 'Maryam Khan' });
    await row.getByTestId('staff-permissions').click();
    const dialog = page.getByRole('dialog');
    await dialog
      .locator('fieldset[data-area="products"]')
      .getByRole('switch', { name: 'Products: Change stock' })
      .click();
    await dialog
      .locator('fieldset[data-area="products"]')
      .getByRole('switch', { name: 'Products: Add and change variants' })
      .click();
    await dialog.getByTestId('save-permissions').click();
    await toastSeen(page, 'Permissions saved');
    const put = (changes) => asStaff('PUT', `/admin/products/${product.id}`, body(changes));
    eq(
      (
        await put({
          variants: [...product.variants, { size: 'XXL', color: 'Teal', stock: 3, price: null }],
        })
      ).status,
      200,
      'she can add a variant with stock now',
    );
    eq((await put({ name: 'nope' })).status, 403, 'but still not rename');
  });

  await step(page, 'revoking cuts her off at once, and can be undone', async () => {
    const row = page.getByTestId('staff-row').filter({ hasText: 'Maryam Khan' });
    await row.getByTestId('staff-revoke').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke access' }).click();
    await toastSeen(page, 'Access revoked');
    await row.getByText('Access revoked').waitFor();
    await shot('08-revoked');
    const refused = await asStaff('GET', '/admin/orders');
    eq(refused.status, 403, 'her open session stops working');
    const login = await api.call(
      'POST',
      '/auth/login',
      { email: staffEmail, password: PASSWORD },
      { auth: false },
    );
    eq(login.status, 403, 'she cannot sign in');
    ok(
      /removed/i.test(login.json.error || login.json.message || ''),
      `says why: ${JSON.stringify(login.json)}`,
    );
    await row.getByTestId('staff-restore').click();
    await toastSeen(page, 'Access given back');
    eq((await asStaff('GET', '/admin/orders')).status, 200, 'works again, permissions kept');
  });

  await step(
    page,
    'the permission list only offers the modules this store has switched on',
    async () => {
      const stamp = now();
      // messages, couriers and branches/warehouses off
      sql(
        `DELETE FROM store_inbox; DELETE FROM store_fulfilment; DELETE FROM store_warehouse; UPDATE store_integrations SET couriers_enabled = 0, updated_at = '${stamp}';`,
      );
      await go(page, '/admin/team');
      const row = page.getByTestId('staff-row').filter({ hasText: 'Maryam Khan' });
      await row.getByTestId('staff-permissions').click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('fieldset[data-area="orders"]').waitFor();
      for (const area of [
        'products',
        'categories',
        'promotions',
        'customers',
        'reports',
        'settings',
      ])
        eq(await dialog.locator(`fieldset[data-area="${area}"]`).count(), 1, `${area} is offered`);
      for (const area of ['messages', 'couriers', 'branches'])
        eq(
          await dialog.locator(`fieldset[data-area="${area}"]`).count(),
          0,
          `${area} is not offered`,
        );
      await shot('08c-permissions-modules-off');
      await dialog.getByRole('button', { name: 'Allow everything' }).click();
      await dialog.getByTestId('save-permissions').click();
      await toastSeen(page, 'Permissions saved');
      const saved = (await api.call('GET', '/admin/team')).json.members[0].permissions;
      ok(saved.includes('orders.delete'), 'allow everything gave the offered areas');
      ok(
        !saved.some((item) => /^(messages|couriers|branches)\./.test(item)),
        'and nothing for the modules that are off',
      );

      // switch them on: they appear, and clearing/ticking works for them too
      sql(
        `INSERT INTO store_inbox (id, enabled, retention_days, updated_at) VALUES (1, 1, 30, '${stamp}'); INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${stamp}'); UPDATE store_integrations SET couriers_enabled = 1, couriers_allowed = 'tcs', updated_at = '${stamp}';`,
      );
      await go(page, '/admin/team');
      await row.getByTestId('staff-permissions').click();
      for (const area of ['messages', 'couriers', 'branches'])
        await dialog.locator(`fieldset[data-area="${area}"]`).waitFor();
      await shot('08d-permissions-modules-on');
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      sql(
        `DELETE FROM store_inbox; DELETE FROM store_fulfilment; UPDATE store_integrations SET couriers_enabled = 0, updated_at = '${stamp}';`,
      );
    },
  );

  await step(
    page,
    'an invitation lasts 48 hours; a new one can be sent only after it has expired',
    async () => {
      const second = await api.call('POST', '/admin/team/members', {
        name: 'Second',
        email: `second.${RUN}@example.com`,
      });
      eq(second.status, 201, 'second fits');
      const id = second.json.member.id;
      const status = async () =>
        (await api.call('GET', '/admin/team')).json.members.find((item) => item.id === id).status;
      eq(await status(), 'invited', 'waiting for a password');
      const mail = await inviteMail(`second.${RUN}@example.com`);
      ok(/48 hours/.test(mail.text), 'the email says the link lasts 48 hours');
      sql(
        `UPDATE password_resets SET expires_at = '2020-01-01T00:00:00.000Z' WHERE user_id = '${id}';`,
      );
      eq(await status(), 'expired', 'the link ran out');
      await go(page, '/admin/team');
      await page
        .getByTestId('staff-row')
        .filter({ hasText: 'Second' })
        .getByText('Invite expired')
        .waitFor();
      await shot('08b-invite-expired');
      eq((await api.call('POST', `/admin/team/members/${id}/invite`)).status, 200, 'sent again');
      eq(await status(), 'invited', 'a fresh link is open');
      const early = await api.call('POST', `/admin/team/members/${id}/invite`);
      eq(early.status, 400, 'while the link still works, no new one can be sent');
      ok(/48 hours/.test(early.json.error), `says why: ${early.json.error}`);
    },
  );

  await step(
    page,
    'her changes are in Activity, and the plan limit stops a third person',
    async () => {
      const activity = (await api.call('GET', '/admin/activity')).json;
      ok(
        JSON.stringify(activity).includes(staffEmail),
        'the activity list shows who changed the product',
      );
      eq((await api.call('GET', '/admin/team')).json.members.length, 2, 'two staff');
      const third = await api.call('POST', '/admin/team/members', {
        name: 'Third',
        email: `third.${RUN}@example.com`,
      });
      eq(third.status, 403, 'third is over the limit');
      eq(third.json.details?.code, 'limit_reached', 'code');
      eq(
        (await api.call('POST', '/admin/team/members', { name: 'Dup', email: staffEmail })).status,
        409,
        'email in use',
      );
      await go(page, '/admin/team');
      await page.getByText('You have reached your staff limit').waitFor();
      await shot('09-limit');
    },
  );

  await step(
    page,
    'removing a staff member deletes the login; switching the team off stops everyone',
    async () => {
      const row = page.getByTestId('staff-row').filter({ hasText: 'Second' });
      await row.getByTestId('staff-remove').click();
      await page.getByRole('dialog').getByRole('button', { name: 'Remove staff member' }).click();
      await toastSeen(page, 'Staff member removed');
      eq((await api.call('GET', '/admin/team')).json.members.length, 1, 'one left');
      sql(`UPDATE store_team SET team_enabled = 0, updated_at = '${now()}';`);
      eq((await asStaff('GET', '/admin/orders')).status, 403, 'switched off: staff are refused');
      eq((await api.call('GET', '/admin/orders')).status, 200, 'the owner is not affected');
    },
  );

  sql("DELETE FROM store_team; DELETE FROM users WHERE role = 'staff';"); // the other sections run as before
});

// Admin → Settings: which events send an email to customers.
section('email-choices', async (page) => {
  const MAIL = process.env.E2E_MAIL;
  if (!MAIL) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it reads the emails the shop sends)',
    );
    return;
  }
  const mails = async () => (await fetch(`${MAIL}/_sent`)).json();
  const register = async (name) => {
    const email = `${name}.${RUN}@example.com`;
    const response = await api.call(
      'POST',
      '/auth/register',
      { name: 'Mail Choice', email, phone: '03005550177', password: 'Passw0rd!x' },
      { auth: false },
    );
    eq(response.status, 201, 'registered');
    return email;
  };
  const template = async (key) =>
    (await api.call('GET', '/admin/email')).json.config.templates[key].enabled;

  await step(page, 'Settings lists the emails and a switch turns one off and on', async () => {
    await go(page, '/admin/login');
    await page.locator('input[type=email]').fill(ADMIN.email);
    await page.locator('input[type=password]').fill(ADMIN.password);
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => !url.pathname.startsWith('/admin/login'));
    await go(page, '/admin/settings');
    const group = page.locator('fieldset[data-group="Account"]');
    await group.waitFor();
    await page.locator('[data-group="Orders"]').getByText('Order shipped').waitFor();
    await page.evaluate(() => document.getElementById('email-choices').scrollIntoView());
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/10-email-choices.png` });
    ok(await template('welcome'), 'on to begin with');
    await group.getByRole('switch', { name: 'Welcome email' }).click();
    await toastSeen(page, 'Welcome email off');
    eq(await template('welcome'), false, 'saved as off');
    eq(await template('status_shipped'), true, 'the others are untouched');
  });

  await step(
    page,
    'an email that is switched off is not sent, and is sent again once on',
    async () => {
      const quiet = await register('quiet');
      await page.waitForTimeout(1500);
      ok(
        !(await mails()).some((item) => item.to.includes(quiet)),
        'no welcome email while it is off',
      );
      await page
        .locator('fieldset[data-group="Account"]')
        .getByRole('switch', { name: 'Welcome email' })
        .click();
      await toastSeen(page, 'Welcome email on');
      const loud = await register('loud');
      let got = false;
      for (let index = 0; index < 30 && !got; index++) {
        got = (await mails()).some((item) => item.to.includes(loud));
        if (!got) await page.waitForTimeout(250);
      }
      ok(got, 'the welcome email arrives once it is on');
    },
  );

  await step(
    page,
    'the "Send emails" switch greys out the list and the shop keeps its other settings',
    async () => {
      const master = page.locator('#email-choices').getByRole('switch', { name: 'Send emails' });
      await master.click();
      await toastSeen(page, 'Emails off');
      ok(
        await page.locator('fieldset[data-group="Orders"]').evaluate((element) => element.disabled),
        'the list is greyed out',
      );
      await master.click();
      await toastSeen(page, 'Emails on');
      ok(
        !(await page
          .locator('fieldset[data-group="Orders"]')
          .evaluate((element) => element.disabled)),
        'and back',
      );
      ok(await template('order_placed'), 'each choice was kept');
    },
  );
});
