import { adminLogin, api, fill, go, ok, section, step, toastSeen } from '../harness.mjs';

section('settings', async (page) => {
  await adminLogin(page);
  await step(page, 'change delivery fee and WhatsApp number', async () => {
    await go(page, '/admin/settings');
    await fill(page, 'Delivery fee', 250);
    await fill(page, 'WhatsApp number', '923001234567');
    await page.getByRole('button', { name: /save settings/i }).click();
    await toastSeen(page, /saved/i);
  });
  await step(page, 'the shop picks the new delivery fee up', async () => {
    const text = (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
    ok(JSON.stringify(text).includes('250'), 'delivery fee not in public settings');
  });
  await step(page, 'invalid WhatsApp number is refused', async () => {
    await fill(page, 'WhatsApp number', '12');
    await page.getByRole('button', { name: /save settings/i }).click();
    await page
      .getByText(/digits|between|invalid|whatsapp/i)
      .first()
      .waitFor({ timeout: 6000 });
  });
});
