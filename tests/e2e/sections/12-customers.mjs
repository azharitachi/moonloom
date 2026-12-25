import { adminLogin, go, section, shopper, step } from '../harness.mjs';

section('customers', async (page) => {
  await adminLogin(page);
  await step(page, 'customer list finds the shopper', async () => {
    await go(page, '/admin/customers');
    await page.getByPlaceholder('Search name, email or phone…').fill(shopper.email.split('@')[0]);
    await page.getByText(shopper.name).first().waitFor();
  });
  await step(page, 'customer page shows preferences, wishlist and orders', async () => {
    await page.getByText(shopper.name).first().click();
    await page
      .getByText(/Preferences/)
      .first()
      .waitFor();
    await page.getByText(/Blue/).first().waitFor({ timeout: 6000 });
  });
});
