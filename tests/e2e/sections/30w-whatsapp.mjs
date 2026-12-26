import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  BASE,
  RUN,
  addFirstAvailable,
  adminLogin,
  api,
  eq,
  go,
  ok,
  productsApi,
  section,
  step,
} from '../harness.mjs';

// WhatsApp order messages: off until the service provider switches it on, credits that carry over from month to month, one credit per
// message, only for shoppers who ticked the box, a refused number gives its credit back, delivery reports, and what the admin and checkout show.
section('whatsapp', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
  const wrangler = (query, extra = []) =>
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
  // the service provider's side lives in the store's database; a raised version tells the store to forget what it remembered
  const sql = (query) => wrangler(`${query} UPDATE store_version SET n = n + 1 WHERE id = 1;`);
  const rows = (query) => JSON.parse(wrangler(query, ['--json']))[0].results;
  const snap = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({
        path: `${process.env.E2E_SHOTS}/${name}.png`,
        fullPage: name.startsWith('admin'),
      });
  };
  const prods = (await productsApi()).products || (await productsApi()).items;
  const full = (await api.call('GET', `/admin/products/${prods[0].id}`)).json.product;
  const line = [{ variantId: full.variants[0].id, qty: 1 }];
  sql('UPDATE store_slots SET enabled = 0;'); // the slots section leaves them on: orders here need no delivery time
  sql(`UPDATE product_variants SET stock = 500 WHERE id = '${full.variants[0].id}';`); // earlier sections may have sold the last one
  const place = async (tag, { optin = true, phone = '03005550199' } = {}) => {
    const out = await api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Wa Shopper', email: `wa.${tag}.${RUN}@example.com`, phone },
        shipping: { address: '9 Message Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: line,
        ...(optin ? { whatsappUpdates: true } : {}),
      },
      { auth: false },
    );
    eq(out.status, 201, `order placed: ${JSON.stringify(out.json)}`);
    return out.json.order;
  };
  const overview = async () => (await api.call('GET', '/admin/whatsapp')).json;
  // messages go out a moment after the request: wait for the log to show what we expect
  const until = async (check, what) => {
    for (let index = 0; index < 40; index += 1) {
      const view = await overview();
      if (check(view)) return view;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();

  await step(page, 'off until the service provider switches it on', async () => {
    sql('DELETE FROM store_whatsapp; DELETE FROM whatsapp_credits; DELETE FROM whatsapp_messages;');
    eq((await overview()).enabled, false, 'the admin is told it is off');
    eq(
      (await api.call('PUT', '/admin/whatsapp', { events: {} })).status,
      404,
      'the store cannot switch it on itself',
    );
    eq(
      (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.waUpdates,
      false,
      'checkout is not offered the box',
    );
    await adminLogin(page);
    await go(page, '/admin/whatsapp');
    await page.getByText('WhatsApp messages are not switched on for this store').waitFor();
    eq(
      await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/whatsapp"]').count(),
      0,
      'no menu link while off',
    );
  });

  await step(page, 'switched on: credits carry over from earlier months', async () => {
    sql("INSERT INTO store_whatsapp (id, enabled, updated_at) VALUES (1, 1, 'now');");
    sql(
      `INSERT INTO whatsapp_credits (id, kind, credits, note, paid, created_at) VALUES ('old-${RUN}', 'topup', 10, 'Last month', 60, '${daysAgo(45)}');
       INSERT INTO whatsapp_credits (id, kind, credits, note, paid, created_at) VALUES ('new-${RUN}', 'topup', 5, 'This month', 30, '${new Date().toISOString()}');`,
    );
    const view = await overview();
    eq(view.enabled, true, 'on');
    eq(view.credits.balance, 15, 'balance');
    eq(view.credits.carried, 10, 'carried over from last month');
    eq(view.credits.added, 5, 'added this month');
    eq(view.credits.used, 0, 'nothing used yet');
    eq(view.connected, true, 'the sending number is connected (test stub)');
    eq(
      (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.waUpdates,
      true,
      'checkout offers the box',
    );
  });

  let shipped;
  await step(page, 'only a shopper who ticked the box gets messages, one credit each', async () => {
    await place('plain', { optin: false });
    await place('first');
    const view = await until(
      (data) => data.messages.some((item) => item.kind === 'order_confirmed'),
      'the confirmation',
    );
    await pause(1000);
    eq((await overview()).messages.length, 1, 'only the order that ticked the box sent a message');
    const sent = view.messages.find((item) => item.kind === 'order_confirmed');
    eq(sent.status, 'sent', 'sent');
    eq(sent.to_phone, '923005550199', 'the number is in international form');
    eq((await overview()).credits.balance, 14, 'one credit used');
    eq((await overview()).credits.used, 1, 'one used this month');
    shipped = await place('ship');
    await until(
      (data) => data.messages.filter((item) => item.kind === 'order_confirmed').length === 2,
      'second confirmation',
    );
  });

  await step(
    page,
    'shipped and delivered send their own message, and a store can switch one off',
    async () => {
      ok(
        (await api.call('PATCH', `/admin/orders/${shipped.id}/status`, { status: 'shipped' }))
          .status < 300,
        'shipped',
      );
      await until((data) => data.messages.some((item) => item.kind === 'order_shipped'), 'shipped');
      const off = await api.call('PUT', '/admin/whatsapp', { events: { order_delivered: false } });
      eq(off.json.events.order_delivered, false, 'delivered is off');
      ok(
        (await api.call('PATCH', `/admin/orders/${shipped.id}/status`, { status: 'delivered' }))
          .status < 300,
        'delivered',
      );
      await pause(1500);
      eq(
        (await overview()).messages.some((item) => item.kind === 'order_delivered'),
        false,
        'a message that is off is not sent',
      );
      await api.call('PUT', '/admin/whatsapp', { events: { order_delivered: true } });
    },
  );

  await step(page, 'a test message costs a credit; a refused number gives it back', async () => {
    const before = (await overview()).credits.balance;
    const good = await api.call('POST', '/admin/whatsapp/test', { phone: '0300 1234567' });
    eq(good.json.result.status, 'sent', 'the test went out');
    eq(good.json.credits.balance, before - 1, 'it used one credit');
    const bad = await api.call('POST', '/admin/whatsapp/test', { phone: '0300 0009999' });
    eq(bad.json.result.status, 'failed', 'the refused number fails');
    eq(bad.json.credits.balance, before - 1, 'its credit was given back');
    eq(
      (await api.call('POST', '/admin/whatsapp/test', { phone: '  ' })).status,
      400,
      'a number is needed',
    );
  });

  await step(page, 'delivery reports are checked by signature; a failed one refunds', async () => {
    const row = (await overview()).messages.find((item) => item.status === 'sent');
    const waId = rows(`SELECT wa_id FROM whatsapp_messages WHERE id = '${row.id}'`)[0].wa_id;
    const report = (status, extra = {}) =>
      JSON.stringify({
        entry: [{ changes: [{ value: { statuses: [{ id: waId, status, ...extra }] } }] }],
      });
    const sign = (body) =>
      `sha256=${createHmac('sha256', 'e2e-wa-secret').update(body).digest('hex')}`;
    const post = (body, signature) =>
      fetch(`${BASE}/api/whatsapp/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(signature ? { 'X-Hub-Signature-256': signature } : {}),
        },
        body,
      });
    eq((await post(report('delivered'))).status, 401, 'no signature is refused');
    eq(
      (await post(report('delivered'), sign(`${report('delivered')} `))).status,
      401,
      'wrong signature',
    );
    eq((await post(report('delivered'), sign(report('delivered')))).status, 200, 'signed report');
    eq(
      (await overview()).messages.find((item) => item.id === row.id).status,
      'delivered',
      'marked delivered',
    );
    const before = (await overview()).credits.balance;
    const failure = report('failed', { errors: [{ title: 'Not on WhatsApp' }] });
    eq((await post(failure, sign(failure))).status, 200, 'failed report accepted');
    const after = await overview();
    const failed = after.messages.find((item) => item.id === row.id);
    eq(failed.status, 'failed', 'marked failed');
    eq(failed.error, 'Not on WhatsApp', 'with the reason');
    eq(after.credits.balance, before + 1, 'its credit came back');
    // WhatsApp checks the address once, with the check word
    const check = (word) =>
      fetch(
        `${BASE}/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${word}&hub.challenge=12345`,
      );
    eq(await (await check('e2e-wa-verify')).text(), '12345', 'echoes the challenge');
    eq((await check('wrong')).status, 403, 'wrong word refused');
  });

  await step(
    page,
    'the Console relay passes a report on to the store that sent the message',
    async () => {
      // One Meta webhook for every store: the Console checks the report and sends the store its own part.
      Object.assign(process.env, {
        CONSOLE_DB_FILE: `${STATE}/relay-console.db`,
        MOONLOOM_OWNER: 'owner@e2e.test',
      });
      const { relay } = await import('../../../console/server/routes/whatsappRelay.mjs');
      const sent = await api.call('POST', '/admin/whatsapp/test', { phone: '0300 1234567' });
      eq(sent.json.result.status, 'sent', 'a message went out');
      const mine = (await overview()).messages.find((item) => item.id === sent.json.result.id);
      const waId = rows(`SELECT wa_id FROM whatsapp_messages WHERE id = '${mine.id}'`)[0].wa_id;
      const raw = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: 'waba',
            changes: [
              {
                field: 'messages',
                value: {
                  statuses: [
                    { id: waId, status: 'read', biz_opaque_callback_data: `e2e~${mine.id}` },
                    {
                      id: 'wamid.other-store',
                      status: 'read',
                      biz_opaque_callback_data: 'other~x1',
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const secret = 'e2e-wa-secret';
      const signature = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
      const out = await relay({
        raw,
        signature,
        secret,
        customers: [{ slug: 'e2e', url: BASE }],
      });
      eq(out.code, 200, 'the relay answered 200');
      eq(out.result.passed, 1, 'one store got its part');
      eq(out.result.unknown[0], 'other', 'the other store is not one of ours');
      eq(
        (await overview()).messages.find((item) => item.id === mine.id).status,
        'read',
        'the store marked the message as read',
      );
      eq(
        (await relay({ raw, signature: 'sha256=00', secret, customers: [] })).code,
        401,
        'bad signature',
      );
    },
  );

  await step(
    page,
    'the shopper can confirm the order by tapping the button on WhatsApp',
    async () => {
      const secret = 'e2e-wa-secret';
      const tap = (orderId, from) =>
        JSON.stringify({
          object: 'whatsapp_business_account',
          entry: [
            {
              id: 'waba',
              changes: [
                {
                  field: 'messages',
                  value: {
                    messages: [
                      {
                        from,
                        type: 'button',
                        button: { text: 'Confirm order', payload: `confirm~e2e~${orderId}` },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        });
      const sign = (raw) => `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
      const post = (raw) =>
        fetch(`${BASE}/api/whatsapp/webhook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sign(raw) },
          body: raw,
        });
      const statusOf = (id) => rows(`SELECT status FROM orders WHERE id = '${id}'`)[0].status;
      const mine = await place('tap');
      eq(statusOf(mine.id), 'pending', 'the order starts pending');
      eq((await post(tap(mine.id, '923009998877'))).status, 200, 'accepted');
      eq(statusOf(mine.id), 'pending', 'a tap from another number does nothing');
      eq((await post(tap(mine.id, '923005550199'))).status, 200, 'accepted');
      eq(statusOf(mine.id), 'confirmed', 'the shopper confirmed it');
      eq(
        rows(
          `SELECT COUNT(*) AS n FROM order_events WHERE order_id = '${mine.id}' AND status = 'confirmed'`,
        )[0].n,
        1,
        'noted in the order history once',
      );
      await post(tap(mine.id, '923005550199'));
      eq(statusOf(mine.id), 'confirmed', 'tapping again changes nothing');
      const other = await place('tap2', { optin: false });
      await post(tap(other.id, '923005550199'));
      eq(statusOf(other.id), 'pending', 'an order whose shopper did not opt in is left alone');
      // through the Console relay (one Meta address for every store)
      const { relay } = await import('../../../console/server/routes/whatsappRelay.mjs');
      const third = await place('tap3');
      const raw = tap(third.id, '923005550199');
      const out = await relay({
        raw,
        signature: sign(raw),
        secret,
        customers: [{ slug: 'e2e', url: BASE }],
      });
      eq(out.result.passed, 1, 'the relay passed the tap to the store');
      eq(statusOf(third.id), 'confirmed', 'confirmed through the relay too');
    },
  );

  await step(page, 'the admin page and the checkout box', async () => {
    await adminLogin(page);
    await go(page, '/admin/whatsapp');
    await page.getByTestId('whatsapp-page').waitFor();
    await page.getByTestId('wa-stats').waitFor();
    await page.getByText('Carried over to').first().waitFor();
    await page.getByTestId('wa-messages').waitFor();
    await page.getByTestId('wa-ledger').waitFor();
    ok(
      (await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/whatsapp"]').count()) > 0,
      'the menu shows WhatsApp once it is on',
    );
    await snap('admin-whatsapp');
    // the shopper side
    await page.context().clearCookies();
    await page.evaluate(() => window.localStorage.clear());
    await addFirstAvailable(page, prods[0].slug);
    await go(page, '/checkout');
    await page.getByTestId('whatsapp-optin').waitFor({ timeout: 8000 });
    await page.keyboard.press('Escape'); // the cart drawer opened when the item was added
    await page.getByTestId('whatsapp-optin').scrollIntoViewIfNeeded();
    await snap('checkout-whatsapp-optin');
    eq(
      await page.getByTestId('whatsapp-optin').locator('input').isChecked(),
      false,
      'the box starts unticked: the shopper must choose',
    );
  });

  await step(page, 'out of credits: the message is skipped and nothing goes negative', async () => {
    const left = (await overview()).credits.balance;
    sql(
      `INSERT INTO whatsapp_credits (id, kind, credits, note, created_at) VALUES ('drain-${RUN}', 'adjust', ${-left}, 'drain', '${new Date().toISOString()}');`,
    );
    await place('dry');
    const view = await until(
      (data) => data.messages.some((item) => item.status === 'skipped'),
      'a skipped message',
    );
    eq(view.credits.balance, 0, 'the balance stays at zero');
    ok(
      /No credits/.test(view.messages.find((item) => item.status === 'skipped').error),
      'says why',
    );
    await adminLogin(page);
    await go(page, '/admin/whatsapp');
    await page.getByText('You are out of credits').waitFor();
    await snap('admin-whatsapp-empty');
  });

  await step(page, 'switching it off hides it but keeps the credits and the history', async () => {
    sql('UPDATE store_whatsapp SET enabled = 0;');
    eq((await overview()).enabled, false, 'off');
    eq(
      (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.waUpdates,
      false,
      'checkout no longer offers it',
    );
    sql('UPDATE store_whatsapp SET enabled = 1;');
    ok((await overview()).ledger.length > 0, 'the history is still there');
  });
});
