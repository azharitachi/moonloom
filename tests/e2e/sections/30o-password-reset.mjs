import { execFileSync } from 'node:child_process';
import { ADMIN, BASE, RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// "Forgot password" for shoppers and for the store admin: the link in the email, one use, one hour, no account hints.
section('password-reset', async (page) => {
  const MAIL = process.env.E2E_MAIL;
  const STATE = process.env.E2E_STATE;
  if (!MAIL) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it reads the emails the shop sends)',
    );
    return;
  }
  const mails = async () => (await fetch(`${MAIL}/_sent`)).json();
  // the newest reset email sent to this address, and the link inside it
  const resetMail = async (to) => {
    for (let index = 0; index < 40; index++) {
      const matches = (await mails()).filter(
        (item) => item.to.includes(to) && /password/i.test(item.subject),
      );
      if (matches.length) return matches[matches.length - 1];
      await page.waitForTimeout(250);
    }
    return null;
  };
  const linkIn = (match) => (match.text.match(/https?:\/\/\S+token=[0-9a-f]+/) || [])[0];
  const email = `forgot.${RUN}@example.com`;
  const OLD = 'Passw0rd!x';
  const NEW = 'Brand-new-pass-1';
  const forgot = (error) => api.call('POST', '/auth/forgot', { email: error }, { auth: false });
  const login = (error, item) =>
    api.call('POST', '/auth/login', { email: error, password: item }, { auth: false });
  await api.call(
    'POST',
    '/auth/register',
    { name: 'Forgetful Shopper', email, phone: '03005550188', password: OLD },
    { auth: false },
  );

  await step(page, 'the shopper log in page has a "Forgot your password?" link', async () => {
    await go(page, '/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await page.waitForURL(/\/forgot-password$/);
    await page.getByRole('heading', { name: 'Forgot your password?' }).waitFor();
  });

  await step(
    page,
    'the answer is the same for an email with no account, and nothing is sent',
    async () => {
      const stranger = `nobody.${RUN}@example.com`;
      const currentForgot = await forgot(stranger);
      const response = await forgot(email);
      eq(currentForgot.status, 200, 'unknown email status');
      eq(response.status, 200, 'known email status');
      eq(currentForgot.json.message, response.json.message, 'same message either way');
      await page.waitForTimeout(500);
      ok(
        !(await mails()).some((item) => item.to.includes(stranger)),
        'an email went to a stranger',
      );
      ok((await forgot('not-an-email')).status === 400, 'a malformed email is refused');
    },
  );

  await step(
    page,
    'the shopper asks for a link on the page and gets the same neutral message',
    async () => {
      await go(page, '/forgot-password');
      await page.locator('input[type=email]').fill(`nobody.${RUN}@example.com`);
      await page.getByRole('button', { name: 'Send reset link' }).click();
      await page.getByText('Check your email').waitFor();
      await page.getByText('If nobody.').waitFor();
    },
  );

  let link;
  await step(page, 'the reset email carries a shopper link for the store', async () => {
    const currentResetMail = await resetMail(email);
    ok(currentResetMail, 'no reset email arrived');
    link = linkIn(currentResetMail);
    ok(link && link.includes('/reset-password?token='), `link: ${link}`);
    ok(!link.includes('/admin/'), 'a shopper link must not open the admin page');
    ok(/Reset your/.test(currentResetMail.subject), `subject: ${currentResetMail.subject}`);
  });

  await step(page, 'the reset page refuses a mismatch and a short password', async () => {
    await page.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
    await page.locator('input[type=password]').nth(0).waitFor();
    await page.locator('input[type=password]').nth(0).fill(NEW);
    await page.locator('input[type=password]').nth(1).fill(`${NEW}x`);
    await page.getByRole('button', { name: 'Save new password' }).click();
    await page.getByText('The two passwords are not the same').waitFor();
    eq((await login(email, OLD)).status, 200, 'old password still works after a failed attempt');
    const short = await api.call(
      'POST',
      '/auth/reset',
      { token: link.split('token=')[1], password: 'abc' },
      { auth: false },
    );
    eq(short.status, 400, 'short password');
  });

  await step(page, 'a new password is saved, the old one stops working', async () => {
    await page.locator('input[type=password]').nth(0).fill(NEW);
    await page.locator('input[type=password]').nth(1).fill(NEW);
    await page.getByRole('button', { name: 'Save new password' }).click();
    await page.getByText('Password changed').waitFor();
    eq((await login(email, NEW)).status, 200, 'new password');
    eq((await login(email, OLD)).status, 401, 'old password');
  });

  await step(page, 'the link works once only', async () => {
    await page.goto(link.replace(/^https?:\/\/[^/]+/, BASE));
    await page.getByText('This link does not work').waitFor();
    const again = await api.call(
      'POST',
      '/auth/reset',
      { token: link.split('token=')[1], password: 'Another-pass-2' },
      { auth: false },
    );
    eq(again.status, 400, 'used link');
    eq((await login(email, NEW)).status, 200, 'password unchanged by the second try');
    await page.getByRole('link', { name: 'Send me a new link' }).click();
    await page.waitForURL(/\/forgot-password$/);
  });

  await step(page, 'a made-up or expired link is refused', async () => {
    const fake = await api.call('GET', `/auth/reset/${'a'.repeat(64)}`, null, { auth: false });
    eq(fake.status, 400, 'made-up token');
    if (!STATE) return;
    await forgot(email);
    const currentResetMail = await resetMail(email);
    const tok = linkIn(currentResetMail).split('token=')[1];
    ok(
      (await api.call('GET', `/auth/reset/${tok}`, null, { auth: false })).status === 200,
      'fresh link',
    );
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
        "UPDATE password_resets SET expires_at = '2020-01-01T00:00:00.000Z';",
      ],
      { stdio: 'ignore' },
    );
    eq(
      (await api.call('GET', `/auth/reset/${tok}`, null, { auth: false })).status,
      400,
      'expired link',
    );
  });

  await step(page, 'only a few links an hour can be asked for', async () => {
    const who = `flood.${RUN}@example.com`;
    await api.call(
      'POST',
      '/auth/register',
      { name: 'Flood Test', email: who, password: OLD },
      { auth: false },
    );
    for (let index = 0; index < 6; index++) await forgot(who);
    await page.waitForTimeout(800);
    const number = (await mails()).filter(
      (item) => item.to.includes(who) && /password/i.test(item.subject),
    ).length;
    eq(number, 3, 'emails sent after six requests');
  });

  await step(page, 'the admin log in page has the link and the admin reset page', async () => {
    await go(page, '/admin/login');
    await page.getByRole('link', { name: 'Forgot your password?' }).click();
    await page.waitForURL(/\/admin\/forgot-password$/);
    await page.getByRole('heading', { name: 'Forgot your admin password?' }).waitFor();
    await page.locator('input[type=email]').fill(ADMIN.email);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await page.getByText('Check your email').waitFor();
  });

  await step(
    page,
    'the admin gets an admin link, resets, signs in, and the password is put back',
    async () => {
      const currentResetMail = await resetMail(ADMIN.email);
      ok(currentResetMail, 'no admin reset email');
      const adminLink = linkIn(currentResetMail);
      ok(adminLink.includes('/admin/reset-password?token='), `admin link: ${adminLink}`);
      await page.goto(adminLink.replace(/^https?:\/\/[^/]+/, BASE));
      await page.locator('input[type=password]').nth(0).fill('Temp-admin-pass-9');
      await page.locator('input[type=password]').nth(1).fill('Temp-admin-pass-9');
      await page.getByRole('button', { name: 'Save new password' }).click();
      await page.getByText('Password changed').waitFor();
      await page.getByRole('link', { name: 'Log in' }).click();
      await page.waitForURL(/\/admin\/login$/);
      eq((await login(ADMIN.email, ADMIN.password)).status, 401, 'old admin password');
      const ok2 = await login(ADMIN.email, 'Temp-admin-pass-9');
      eq(ok2.status, 200, 'admin new password');
      // put it back through the same flow so the tests after this one can still sign in
      await forgot(ADMIN.email);
      const all = (await mails()).filter(
        (item) => item.to.includes(ADMIN.email) && /password/i.test(item.subject),
      );
      const back = linkIn(all[all.length - 1]).split('token=')[1];
      const response = await api.call(
        'POST',
        '/auth/reset',
        { token: back, password: ADMIN.password },
        { auth: false },
      );
      eq(response.status, 200, 'restore admin password');
      await adminLogin(page);
    },
  );
});
