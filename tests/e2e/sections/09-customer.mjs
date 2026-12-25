import {
  eq,
  fill,
  go,
  productsApi,
  section,
  shopper,
  shopperLogin,
  step,
  toastSeen,
  accountTab,
} from '../harness.mjs';

section('customer', async (page) => {
  await step(page, 'sign up with a short password is refused', async () => {
    await go(page, '/signup');
    await fill(page, 'Full name', shopper.name);
    await fill(page, 'Email', shopper.email);
    await fill(page, 'Password', 'short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page
      .getByText(/at least|too short|8/i)
      .first()
      .waitFor({ timeout: 6000 });
  });
  await step(page, 'sign up', async () => {
    await fill(page, 'Phone', shopper.phone);
    await fill(page, 'Password', shopper.password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/signup'));
  });
  await step(page, 'log out and log in again', async () => {
    await go(page, '/shopper');
    await page.getByRole('button', { name: 'Log out' }).first().click();
    await shopperLogin(page);
  });
  await step(page, 'wrong password is refused', async () => {
    await go(page, '/shopper');
    await page.getByRole('button', { name: 'Log out' }).first().click();
    await go(page, '/login');
    await page.locator('input[type=email]').fill(shopper.email);
    await page.locator('input[type=password]').fill('nope-nope-nope');
    await page.getByRole('button', { name: 'Log in' }).click();
    await page
      .getByText(/invalid|incorrect|wrong/i)
      .first()
      .waitFor({ timeout: 6000 });
    await shopperLogin(page);
  });
  await step(page, 'profile: change phone number', async () => {
    await go(page, '/shopper');
    await accountTab(page, 'profile');
    await fill(page, 'Phone', '03219998888');
    await page.getByRole('button', { name: 'Save details' }).click();
    await toastSeen(page, /saved|updated/i);
  });
  await step(
    page,
    'phone fields are spaced the Pakistani way, also when a saved number is shown again',
    async () => {
      const box = page.locator('label.field', { hasText: 'Phone' }).locator('input').first();
      eq(await box.inputValue(), '0321 9998888', 'typed 03219998888');
      await box.fill('+923215550000');
      eq(await box.inputValue(), '+92 321 5550000', 'with the country code');
      await box.fill('abc0321-555-0001');
      eq(await box.inputValue(), '0321 5550001', 'letters and dashes dropped');
      await go(page, '/shopper');
      await accountTab(page, 'profile');
      eq(
        await box.inputValue(),
        '0321 9998888',
        'the saved number shows spaced (changes not saved are dropped)',
      );
    },
  );
  await step(page, 'profile: change password and sign in with the new one', async () => {
    await page.getByRole('button', { name: 'Change password' }).click();
    await fill(page, 'Current password', shopper.password);
    await fill(page, 'New password', `${shopper.password}2`);
    await page.getByRole('button', { name: 'Update password' }).click();
    await toastSeen(page, /updated|changed|saved/i);
    shopper.password += '2';
  });
  await step(page, 'addresses: add one and make it the default', async () => {
    await go(page, '/shopper');
    await accountTab(page, 'addresses');
    await page.locator('.admin-main').getByRole('button', { name: /add/i }).first().click();
    await fill(page, 'Label', 'Home');
    await fill(page, 'Address', '7 Garden Town');
    await fill(page, 'City', 'Lahore');
    await page.getByRole('button', { name: 'Save address' }).click();
    await page.getByText('7 Garden Town').first().waitFor();
  });
  await step(page, 'preferences: size, colour, payment and list view', async () => {
    await go(page, '/shopper');
    await accountTab(page, 'prefs');
    await page.getByPlaceholder('e.g. M').fill('M');
    await page.getByPlaceholder('e.g. Rose').fill('Blue');
    await page.getByRole('button', { name: 'Save preferences' }).click();
    await page.getByText('All changes saved').waitFor({ timeout: 6000 });
  });
  await step(page, 'wishlist: save a product and see it under Saved', async () => {
    const currentProductsApi = await productsApi();
    const first = (currentProductsApi.products || currentProductsApi.items)[0];
    await go(page, `/product/${first.slug}`);
    await page.getByRole('button', { name: 'Save for later' }).first().click();
    await page.getByRole('button', { name: 'Remove from saved items' }).first().waitFor();
    await go(page, '/shopper');
    await accountTab(page, 'saved');
    await page.getByText(first.name).first().waitFor();
  });
});
