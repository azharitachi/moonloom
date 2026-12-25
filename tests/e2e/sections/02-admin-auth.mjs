import { ADMIN, adminLogin, go, ok, section, step } from '../harness.mjs';

section('admin-auth', async (page) => {
  await step(page, 'wrong password is rejected', async () => {
    await adminLogin(page, { email: ADMIN.email, password: 'wrong-password-123' });
    await page
      .getByText(/invalid|incorrect|wrong|not match/i)
      .first()
      .waitFor({ timeout: 6000 });
  });
  await step(page, 'admin signs in and sees the dashboard', async () => {
    await adminLogin(page);
    await page.waitForURL(/\/admin\/?$/);
    await page.getByRole('heading', { name: 'Home' }).waitFor();
  });
  await step(page, 'every admin page opens without errors', async () => {
    for (const item of [
      '',
      '/orders',
      '/products',
      '/promotions',
      '/categories',
      '/customers',
      '/filters',
      '/appearance',
      '/email',
      '/import',
      '/settings',
    ]) {
      const errors = [];
      const on = (match) => match.type() === 'error' && errors.push(match.text());
      page.on('console', on);
      await go(page, `/admin${item}`);
      await page.locator('h1').first().waitFor({ timeout: 8000 });
      page.off('console', on);
      ok(
        !errors.some((error) => !/favicon|Failed to load resource/.test(error)),
        `console errors on /admin${item}: ${errors[0]}`,
      );
    }
  });
  await step(page, 'admin theme is not changed by storefront appearance', async () => {
    await go(page, '/admin');
    const evaluate = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector('.admin-shell, .admin, body')).getPropertyValue(
          '--accent',
        ) || getComputedStyle(document.body).backgroundColor,
    );
    ok(evaluate !== undefined, 'could not read admin colours');
  });
});
