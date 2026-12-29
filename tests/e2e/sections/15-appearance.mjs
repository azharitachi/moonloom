import { RUN, adminLogin, field, go, section, step, toastSeen } from '../harness.mjs';

section('appearance', async (page) => {
  await adminLogin(page);
  await step(page, 'appearance page opens with a live preview', async () => {
    await go(page, '/admin/appearance');
    await page.getByText('Live preview').first().waitFor();
  });
  await step(page, 'change the store name and publish', async () => {
    await page.getByRole('tab', { name: 'Brand', exact: true }).click();
    const input = field(page, 'Store name').locator('input').first();
    await input.fill(`E2E Shop ${RUN}`);
    await page.getByRole('button', { name: /save & publish/i }).click();
    await toastSeen(page, /saved|published/i);
  });
  await step(page, 'the storefront shows the new name', async () => {
    await go(page, '/');
    await page.getByText(`E2E Shop ${RUN}`).first().waitFor();
  });
  await step(page, 'admin looks the same after the storefront changed', async () => {
    await go(page, '/admin');
    await page.locator('h1').first().waitFor();
  });
  const homeTab = async () => {
    await go(page, '/admin/appearance?tab=home');
    await page.getByText('Seasonal look').first().waitFor();
  };
  const publish = async () => {
    await page.getByRole('button', { name: /save & publish/i }).click();
    await toastSeen(page, /saved|published/i);
  };
  await step(page, 'a seasonal look and the category sidebar show in the shop', async () => {
    await homeTab();
    await page.getByRole('button', { name: /Category sidebar/ }).click();
    await page
      .locator('section', { hasText: 'Seasonal look' })
      .first()
      .getByRole('button')
      .nth(1) // the first button folds the card
      .click();
    await page.getByRole('option', { name: 'Black Friday' }).click();
    const days = page
      .locator('section', { hasText: 'Seasonal look' })
      .first()
      .locator('input[type=date]');
    await days.nth(0).fill('2020-01-01');
    await days.nth(1).fill('2099-12-31');
    await publish();
    await go(page, '/');
    await page.getByText('The big sale is on.').first().waitFor();
    await page.locator('.cat-side').first().waitFor({ state: 'attached' });
  });
  await step(page, 'switching them off puts the shop back', async () => {
    await homeTab();
    await page.getByRole('button', { name: /^Classic/ }).click();
    await page
      .locator('section', { hasText: 'Seasonal look' })
      .first()
      .getByRole('button')
      .nth(1) // the first button folds the card
      .click();
    await page.getByRole('option', { name: 'None' }).click();
    await publish();
    await go(page, '/');
    await page.getByText('The big sale is on.').first().waitFor({ state: 'detached' });
    await page.locator('.cat-side').first().waitFor({ state: 'detached' });
  });
  await step(page, 'the phone bottom bar can be turned off', async () => {
    await go(page, '/admin/appearance?tab=header');
    await page.getByText('Bottom bar on phones').first().waitFor();
    await page.getByRole('button', { name: 'Off', exact: true }).click();
    await publish();
    await go(page, '/');
    await page.locator('.tabbar').first().waitFor({ state: 'detached' });
    await go(page, '/admin/appearance?tab=header');
    await page.getByRole('button', { name: 'Bar', exact: true }).click();
    await publish();
  });
  await step(page, 'email page opens (sending is not tested)', async () => {
    await go(page, '/admin/email');
    await page.locator('h1').first().waitFor();
  });
});
