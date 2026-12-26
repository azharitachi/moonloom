import { execFileSync } from 'node:child_process';
import {
  RUN,
  addFirstAvailable,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  productsApi,
  section,
  step,
} from '../harness.mjs';

// Time slots: the owner sets up a week, the shopper picks a day and a time at checkout, a full slot is refused, and the order shows its slot.
section('slots', async (page) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
  // the service provider's switch lives in the store's database; a raised version tells the store to forget what it remembered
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
        `${query} UPDATE store_version SET n = n + 1 WHERE id = 1;`,
      ],
      { stdio: 'ignore' },
    );
  const prods = (await productsApi()).products || (await productsApi()).items;
  const tee = prods[0];
  const full = (await api.call('GET', `/admin/products/${tee.id}`)).json.product;
  const line = [{ variantId: full.variants[0].id, qty: 1 }];
  // every day of the week has two slots, so the test works whatever day it runs: 10:00 takes one order, 12:00 takes any number
  const everyDay = [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [
    { day, start: '10:00', end: '11:00', capacity: 1 },
    { day, start: '12:00', end: '13:00', capacity: 0 },
  ]);
  const config = {
    enabled: true,
    required: true,
    lead_minutes: 0,
    days_ahead: 3,
    timezone: 'Asia/Karachi',
    windows: everyDay,
    closed: [],
  };
  const order = (slot, tag) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: {
          name: 'Slot Shopper',
          email: `slot.${tag}.${RUN}@example.com`,
          phone: '03005550123',
        },
        shipping: { address: '5 Slot Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: line,
        ...(slot ? { slot } : {}),
      },
      { auth: false },
    );
  let tomorrow;

  await step(page, 'slots are off until the service provider switches them on', async () => {
    sql('DELETE FROM store_slots;');
    const refused = await api.call('PUT', '/admin/slots', config);
    eq(refused.status, 404, 'the store cannot switch them on itself');
    eq(
      (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json.slots,
      false,
      'no slots',
    );
    await adminLogin(page);
    await go(page, '/admin/slots');
    await page.getByText('Time slots are not switched on for this store').waitFor();
    eq(
      await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/slots"]').count(),
      0,
      'no menu link while off',
    );
    sql("INSERT INTO store_slots (id, enabled, updated_at) VALUES (1, 1, 'now');");
    await page.context().clearCookies(); // the shopper steps that follow browse as a guest
    await page.evaluate(() => window.localStorage.clear());
  });

  await step(page, 'the owner cannot save a bad slot', async () => {
    const overlap = await api.call('PUT', '/admin/slots', {
      ...config,
      windows: [everyDay[0], { day: 0, start: '10:30', end: '11:30', capacity: 1 }],
    });
    eq(overlap.status, 400, 'overlapping slots');
  });

  await step(page, 'the owner saves a week and the shop switches slots on', async () => {
    const saved = await api.call('PUT', '/admin/slots', config);
    eq(saved.status, 200, `saved: ${JSON.stringify(saved.json)}`);
    const shop = await api.call('GET', '/settings?parts=shop', null, { auth: false });
    eq(shop.json.slots, true, 'the checkout is told slots are on');
    const offered = (await api.call('GET', '/slots', null, { auth: false })).json;
    ok(offered.enabled && offered.days.length >= 2, `days offered: ${offered.days?.length}`);
    tomorrow = offered.days.find((day) => day.day > offered.today);
    ok(
      tomorrow.slots.some((slot) => slot.start === '10:00'),
      'tomorrow has the 10:00 slot',
    );
    ok(!JSON.stringify(offered).includes('capacity'), 'shoppers are not told the limits');
  });

  await step(
    page,
    'an order needs a slot, takes it, and the next order finds it full',
    async () => {
      const missing = await order(null, 'none');
      eq(missing.status, 400, 'no slot chosen');
      const choice = { day: tomorrow.day, start: '10:00' };
      const placed = await order(choice, 'one');
      eq(placed.status, 201, `placed: ${JSON.stringify(placed.json)}`);
      eq(placed.json.order.slot.starts_at, '10:00', 'the order carries its slot');
      const again = await order(choice, 'two');
      eq(again.status, 409, 'the slot holds one order');
      ok(
        /taken|available/.test(again.json.error || again.json.message || ''),
        'says the slot is gone',
      );
      const offered = (await api.call('GET', '/slots', null, { auth: false })).json;
      const slot = offered.days
        .find((day) => day.day === tomorrow.day)
        .slots.find((item) => item.start === '10:00');
      eq(slot.full, true, 'shown as full');
      const open = await order({ day: tomorrow.day, start: '12:00' }, 'three');
      eq(open.status, 201, 'a slot without a limit keeps taking orders');
      const bogus = await order({ day: tomorrow.day, start: '10:15' }, 'four');
      eq(bogus.status, 409, 'a time that is not a slot is refused');
      const listed = (await api.call('GET', '/admin/orders?limit=50')).json.items.find(
        (item) => item.id === placed.json.order.id,
      );
      eq(listed.slot.day, tomorrow.day, 'the admin order list has the slot');
    },
  );

  await step(
    page,
    'the shopper picks a time at checkout and sees it on the confirmation',
    async () => {
      await page.addInitScript(() => localStorage.setItem('ml_cart_open', '0'));
      await page.setViewportSize({ width: 390, height: 844 }); // a phone: this is where picking a time has to be easy
      await addFirstAvailable(page, tee.slug);
      await go(page, '/checkout');
      await page.getByTestId('slot-picker').waitFor();
      await fill(page, 'Full name', 'Slot Browser');
      await fill(page, 'Phone / WhatsApp', '03005550199');
      await fill(page, 'Email', `slotui.${RUN}@example.com`);
      await fill(page, 'Street address', '9 Slot Lane');
      await fill(page, 'City', 'Lahore');
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.getByText('Choose a delivery time').waitFor();
      await page.getByTestId(`slot-day-${tomorrow.day}`).click();
      const full10 = page.getByTestId(`slot-${tomorrow.day}-10:00`);
      ok(await full10.isDisabled(), 'the full slot cannot be chosen');
      await page.getByTestId(`slot-${tomorrow.day}-12:00`).click();
      await page.getByTestId('slot-summary').waitFor();
      ok(
        /Arriving.*12.*1 pm/.test(await page.getByTestId('slot-summary').innerText()),
        'the choice shows on top',
      );
      // every time row is a big tap target
      const row = await page.getByTestId(`slot-${tomorrow.day}-12:00`).boundingBox();
      ok(
        row.height >= 48 && row.width > 300,
        `a time row is big enough to tap on a phone: ${row.width}x${row.height}`,
      );
      if (process.env.E2E_SHOTS) {
        await page.getByTestId('slot-picker').scrollIntoViewIfNeeded();
        await page
          .getByTestId('slot-picker')
          .screenshot({ path: `${process.env.E2E_SHOTS}/checkout-slots-mobile.png` });
      }
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//);
      await page.getByTestId('order-slot').waitFor();
      ok(
        /12.*1 pm/.test(await page.getByTestId('order-slot').innerText()),
        'the confirmation shows the time',
      );
      await page.setViewportSize({ width: 1280, height: 800 });
    },
  );

  await step(page, 'the owner sees the bookings and the setup', async () => {
    await adminLogin(page);
    await go(page, '/admin/slots');
    await page.getByTestId('slots-bookings').waitFor();
    await page.getByTestId(`slots-book-${tomorrow.day}`).waitFor();
    if (process.env.E2E_SHOTS)
      await page.screenshot({
        path: `${process.env.E2E_SHOTS}/admin-slots-bookings.png`,
        fullPage: true,
      });
    await page.getByTestId('slots-tab-setup').click();
    await page.getByTestId('slots-day-1').waitFor();
    // the builder's default is Mon-Sat, 9-5, 2-hour slots: every one of those already exists (10:00 and 12:00 windows overlap), so nothing is added
    await page.getByTestId('slot-builder').waitFor();
    ok(
      /Adds \d+ slots?/.test(await page.getByTestId('builder-preview').innerText()) ||
        /already/.test(await page.getByTestId('builder-preview').innerText()),
      'the builder says what it will add before it adds it',
    );
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/admin-slots-form.png` });
  });

  await step(
    page,
    'a week is built in one click and a slot is changed right where it is',
    async () => {
      await api.call('PUT', '/admin/slots', { ...config, enabled: true, windows: [everyDay[0]] }); // Sunday 10:00 only
      await go(page, '/admin/slots?tab=setup');
      await page.getByTestId('slot-builder').waitFor();
      const before = await page.getByTestId('slot-pill').count();
      await page.getByTestId('builder-add').click(); // Mon-Sat 9-5 in 2-hour slots: 4 a day
      eq(
        await page.getByTestId('slot-pill').count(),
        before + 24,
        'six days of four slots were added',
      );
      const monday = page.getByTestId('slots-day-1').getByTestId('slot-pill').first();
      await monday.getByRole('button', { name: /More orders/ }).click();
      await monday.getByRole('button', { name: /More orders/ }).click();
      ok(/12/.test(await monday.innerText()), 'the + button raises the limit from 10 to 12');
      await page
        .getByTestId('slots-day-1')
        .getByRole('button', { name: /^Remove/ })
        .last()
        .click();
      eq(
        await page.getByTestId('slots-day-1').getByTestId('slot-pill').count(),
        3,
        'a slot is removed with its cross',
      );
      await page.getByRole('button', { name: 'Save time slots' }).click();
      await page.getByText('Time slots saved').waitFor();
      const saved = (await api.call('GET', '/admin/slots')).json.config;
      eq(saved.windows.filter((item) => item.day === 1).length, 3, 'Monday has three slots saved');
      eq(saved.windows.find((item) => item.day === 1).capacity, 12, 'and the changed limit');
      eq(
        saved.windows.length,
        1 + 3 + 20,
        'the other five days kept their four slots; Sunday its one',
      );
    },
  );

  await step(
    page,
    'the service provider switches slots off: the admin hides them, setup is kept',
    async () => {
      sql('UPDATE store_slots SET enabled = 0;');
      const shop = await api.call('GET', '/settings?parts=shop', null, { auth: false });
      eq(shop.json.slots, false, 'the shop reports slots off');
      eq((await order(null, 'after')).status, 201, 'orders go through without a slot');
      await go(page, '/admin/orders');
      eq(
        await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/slots"]').count(),
        0,
        'no Time slots link',
      );
      sql('UPDATE store_slots SET enabled = 1;');
      eq(
        (await api.call('GET', '/admin/slots')).json.config.windows.length > 0,
        true,
        'the setup was kept',
      );
    },
  );
});
