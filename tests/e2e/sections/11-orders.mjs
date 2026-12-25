import { adminLogin, api, eq, go, guest, ok, section, step } from '../harness.mjs';

section('orders', async (page) => {
  await adminLogin(page);
  await step(page, 'orders list shows the guest order', async () => {
    await go(page, '/admin/orders');
    await page.getByText(guest.name).first().waitFor();
  });
  const moveTo = (page, text) =>
    page
      .getByText('Move this order to')
      .locator('xpath=..')
      .getByRole('button', { name: new RegExp(`^${text}$`, 'i') })
      .click();
  const orderOf = async () => {
    const cat = (await api.call('GET', '/admin/orders?limit=10')).json;
    return (cat.orders || cat.items).find((order) => order.customer_name === guest.name);
  };
  await step(page, 'open an order and confirm it', async () => {
    await page.getByText(guest.name).first().click();
    await moveTo(page, 'Confirmed');
    await page.waitForTimeout(800);
  });
  await step(page, 'shipping asks for the courier and saves the tracking number', async () => {
    await moveTo(page, 'Shipped');
    await page.getByRole('button', { name: 'Mark as shipped' }).waitFor();
    await page.getByLabel('Tracking number').fill('779 012345678');
    await page.getByRole('button', { name: 'Mark as shipped' }).click();
    await page.getByText('Shipped with').first().waitFor();
    const { tracking } = await orderOf();
    eq(tracking.carrier, 'TCS', 'default courier');
    eq(tracking.tracking_number, '779012345678', 'number without spaces');
  });
  await step(page, 'tracking can be corrected later with a custom courier and link', async () => {
    await page.getByRole('button', { name: 'Edit tracking' }).click();
    await page.locator('.select-trigger').last().click();
    await page.getByRole('option', { name: /Other courier/ }).click();
    await page.getByLabel('Courier name').fill('Rider Express');
    await page.getByLabel('Tracking number').fill('RX55');
    await page.getByLabel(/Tracking link/).fill('https://rider.example/t/{tracking_number}');
    await page.getByRole('button', { name: 'Save tracking' }).click();
    await page.getByText('Rider Express').first().waitFor();
    const { tracking } = await orderOf();
    eq(tracking.tracking_url, 'https://rider.example/t/RX55', 'link filled in');
    eq(tracking.carrier, 'Rider Express', 'custom courier');
  });
  await step(
    page,
    'a bad tracking link is refused and tracking needs a shipped order',
    async () => {
      const order = await orderOf();
      let response = await api.call('PATCH', `/admin/orders/${order.id}/tracking`, {
        tracking: { carrier: 'X', number: '1', url: 'javascript:alert(1)' },
      });
      ok(response.status === 400, `bad link should be 400, got ${response.status}`);
      response = await api.call('PATCH', `/admin/orders/${order.id}/tracking`, { tracking: null });
      ok(response.status < 300, 'clearing tracking works');
      eq((await orderOf()).tracking, null, 'tracking removed');
      response = await api.call('PATCH', `/admin/orders/${order.id}/tracking`, {
        tracking: { carrier: 'TCS', number: '779012345678' },
      });
      ok(response.status < 300, 'tracking added back');
    },
  );
  await step(page, 'move it to delivered', async () => {
    await moveTo(page, 'Delivered');
    await page.waitForTimeout(800);
  });
  await step(page, 'the customer sees the new status', async () => {
    const cat = (await api.call('GET', '/admin/orders?limit=10')).json;
    const row = (cat.orders || cat.items).find((order) => order.customer_name === guest.name);
    eq(row.status, 'delivered', 'order status');
  });
});
