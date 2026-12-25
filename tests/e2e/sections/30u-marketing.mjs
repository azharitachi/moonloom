import { adminLogin, api, eq, go, ok, productsApi, section, step, toastSeen } from '../harness.mjs';

// Marketing, the owner's side: asking for ads, the price shown, the limits, taking a request back, and the page.
// (The service's side — invoice, payment, start, results — is covered in tests/unit/marketing.test.mjs.)
section('marketing', async (page) => {
  const [item] = (await productsApi()).items.filter((one) => !one.upcoming && !one.price_tba);
  ok(item, 'the test store needs a product on sale');
  const ask = (body) =>
    api.call('POST', '/admin/marketing', {
      goal: 'sales',
      kind: 'store',
      platforms: ['facebook'],
      budget: 10000,
      days: 14,
      ...body,
    });

  await step(
    page,
    'the owner can ask for ads for a product and sees the price with the fee',
    async () => {
      const made = await ask({
        kind: 'product',
        targetId: item.id,
        platforms: ['facebook', 'tiktok'],
      });
      eq(made.status, 201, JSON.stringify(made.json));
      eq(made.json.status, 'requested', 'it waits for the service');
      eq(made.json.target_name, item.name, 'the product name is saved');
      eq(made.json.total, 12000, '10,000 for ads + 20% fee');
    },
  );

  await step(page, 'bad requests are refused with a reason', async () => {
    for (const [body, text] of [
      [{ platforms: [] }, /at least one place/],
      [{ budget: 500 }, /between 3,000/],
      [{ days: 9 }, /how long/],
      [{ kind: 'product', targetId: 'nope' }, /Choose the product/],
    ]) {
      const bad = await ask(body);
      eq(bad.status, 400, JSON.stringify(body));
      ok(
        text.test(bad.json?.error || bad.json?.message || ''),
        `${bad.json?.error} for ${JSON.stringify(body)}`,
      );
    }
  });

  await step(page, 'a request can be taken back until it is invoiced', async () => {
    const { requests } = (await api.call('GET', '/admin/marketing')).json;
    const mine = requests.find((one) => one.status === 'requested');
    eq((await api.call('POST', `/admin/marketing/${mine.id}/cancel`)).status, 200, 'cancelled');
    const again = await api.call('POST', `/admin/marketing/${mine.id}/cancel`);
    eq(again.status, 400, 'a cancelled one cannot be cancelled again');
  });

  await step(page, 'the Marketing page lets the owner ask for ads from a side panel', async () => {
    await adminLogin(page);
    await go(page, '/admin/marketing');
    await page.getByTestId('mk-ask').click();
    await page.getByTestId('mk-form').waitFor();
    await page.getByTestId('mk-tiktok').click();
    await page.getByTestId('mk-budget').fill('25000');
    await page.getByText('You pay Rs. 30,000', { exact: false }).waitFor();
    await page.getByTestId('mk-send').click();
    await toastSeen(page, 'Request sent');
    const card = page.getByTestId('mk-request').first();
    await card.getByText('Waiting for your invoice').waitFor();
    ok(/25,000/.test(await card.innerText()), 'the new request shows the ad budget');
  });

  await step(page, 'the page cancels a request after confirming', async () => {
    await page
      .getByTestId('mk-request')
      .first()
      .getByRole('button', { name: 'Cancel request' })
      .click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel request' }).click();
    await toastSeen(page, 'Request cancelled');
  });
});
