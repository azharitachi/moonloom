import { execFileSync } from 'node:child_process';
import { addDays } from '../../../api/shared/services/appointments/time.js';
import {
  BASE,
  RUN,
  adminLogin,
  api,
  eq,
  go,
  ok,
  pickSelect,
  productsApi,
  section,
  step,
} from '../harness.mjs';

// Appointments: off until the service provider switches it on; the store adds services and people; a shopper books a service with a
// person (their profile and price are shown), sees it, moves and cancels it; the store sees the day by person, books a walk-in,
// marks who came, and cancels; two people can never get the same time; switched off again, nothing is lost.
section('appointments', async (page) => {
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
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true });
  };
  const settings = async () =>
    (await api.call('GET', '/settings?parts=shop', null, { auth: false })).json;
  const shop = (method, path, body) =>
    api.call(method, `/appointments${path}`, body, { auth: false });
  const admin = (method, path, body) => api.call(method, `/admin/appointments${path}`, body);
  // earlier sections leave a shopper signed in: guests are tested signed out
  const signOut = async () => {
    await go(page, '/');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.context().clearCookies();
  };
  const customer = { name: 'Hina Salon', email: `hina.${RUN}@example.com`, phone: '03005550142' };
  sql('UPDATE store_slots SET enabled = 0;'); // delivery times are not part of this
  const first = (await productsApi()).products?.[0] || (await productsApi()).items[0];
  const base = (await api.call('GET', `/admin/products/${first.id}`)).json.product;
  const service = async (name, price) => {
    const out = await api.call('POST', '/admin/products', {
      name,
      category_id: base.category_id,
      price,
      images: [],
      description: 'Done by a professional',
      is_active: 1,
      stock: 0,
    });
    eq(out.status, 201, `service product created: ${JSON.stringify(out.json)}`);
    return out.json.product;
  };
  const allWeek = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    start: '09:00',
    end: '21:00',
  }));
  let cut;
  let colour;
  let sana;
  let zoya;
  let today;
  let tomorrow;
  let booked; // { id, number } of the shopper's booking

  await step(page, 'off until the service provider switches it on', async () => {
    sql('DELETE FROM store_appointments;');
    eq((await api.call('GET', '/admin/appointments')).status, 404, 'no admin page while off');
    eq((await shop('GET', '')).status, 404, 'nothing to book while off');
    eq((await settings()).appointments, false, 'shoppers see a normal shop');
    await adminLogin(page);
    await go(page, '/admin/products');
    eq(
      await page.locator(':is(.admin-nav, .sec-tabs) a[href="/admin/appointments"]').count(),
      0,
      'no Appointments link while off',
    );
    await go(page, '/');
    eq(await page.getByTestId('header-book').count(), 0, 'no Book now button');
    await go(page, '/book');
    await page.getByText('Bookings are not open').waitFor();
  });

  await step(page, 'switched on: the store sets up its services and people', async () => {
    sql("INSERT INTO store_appointments (id, enabled, updated_at) VALUES (1, 1, 'now');");
    const shown = await settings();
    eq(shown.appointments, true, 'on');
    eq(
      shown.appointmentsWord,
      'Stylist',
      'people are called Stylist until the store says otherwise',
    );
    cut = await service(`Haircut ${RUN}`, 2000);
    colour = await service(`Hair colour ${RUN}`, 6000);
    for (const [item, minutes] of [
      [cut, 60],
      [colour, 120],
    ])
      eq(
        (await admin('PUT', `/services/${item.id}`, { bookable: true, duration: minutes })).status,
        200,
        'bookable',
      );
    eq(
      (await admin('PUT', `/services/${cut.id}`, { bookable: true, duration: 7 })).status,
      400,
      'a time must be a multiple of 5 minutes',
    );
    sana = (
      await admin('POST', '/providers', {
        name: 'Sana',
        title: 'Senior stylist',
        bio: 'Twelve years of cuts, colour and bridal work.',
        specialities: ['Bridal', 'Colour'],
        years: 12,
        languages: 'Urdu, English',
        hours: allWeek,
        services: [{ productId: cut.id, price: 3000 }, { productId: colour.id }],
      })
    ).json;
    ok(sana.id, `a person was added: ${JSON.stringify(sana)}`);
    eq((await admin('POST', '/providers', { name: '' })).status, 400, 'a name is needed');
    eq(
      (
        await admin('POST', '/providers', {
          name: 'Bad hours',
          hours: [{ weekday: 1, start: '18:00', end: '09:00' }],
        })
      ).status,
      400,
      'hours must end after they start',
    );
    const info = (await shop('GET', '')).json;
    eq(info.services.length >= 2, true, 'both services are offered');
    eq(
      info.services.find((item) => item.id === cut.id).fromPrice,
      3000,
      'the price is the one of the only person',
    );
  });

  await step(
    page,
    'the store adds a person in the admin: profile, services and their own price',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/providers');
      await page.getByTestId('providers-page').waitFor();
      await page.getByTestId('add-provider').click();
      await page.getByTestId('provider-panel').waitFor();
      await page.getByTestId('provider-name').fill('Zoya');
      await page.getByTestId('provider-title').fill('Colourist');
      await page.getByTestId('provider-bio').fill('Loves balayage and bright fashion colours.');
      await page.getByTestId('provider-speciality').fill('Balayage');
      await page.getByTestId('provider-speciality').press('Enter');
      await page.getByRole('switch', { name: `Does Hair colour ${RUN}` }).click();
      await page.getByTestId(`svc-price-Hair colour ${RUN}`).fill('7500');
      await snap('admin-provider-panel');
      await page.getByTestId('provider-save').click();
      await page.getByTestId('person-Zoya').waitFor();
      zoya = (await admin('GET', '/providers')).json.items.find((item) => item.name === 'Zoya');
      eq(zoya.services[0].price, 7500, 'the price of this person was saved');
      eq(zoya.specialities[0], 'Balayage', 'the speciality was saved');
      // the weekly hours the panel starts with leave Sunday free: make this person work every day, so the test needs no particular day
      eq((await admin('PUT', `/providers/${zoya.id}`, { hours: allWeek })).status, 200, 'hours');
      await snap('admin-providers');
    },
  );

  await step(page, 'the Services tab marks products as services', async () => {
    await page.getByTestId('tab-services').click();
    await page.getByTestId('services-tab').waitFor();
    await page.getByTestId(`service-minutes-Haircut ${RUN}`).waitFor();
    eq(
      await page.getByTestId(`service-minutes-Haircut ${RUN}`).inputValue(),
      '60',
      'the time it takes',
    );
    await snap('admin-services');
  });

  await step(page, 'the shopper chooses a service, sees the people and their price', async () => {
    const out = (await shop('GET', `/services/${colour.id}/providers`)).json;
    eq(out.providers.length, 2, 'two people do colour');
    eq(
      out.providers.find((item) => item.name === 'Zoya').price,
      7500,
      'Zoya charges her own price',
    );
    eq(
      out.providers.find((item) => item.name === 'Sana').price,
      6000,
      'Sana charges the service price',
    );
    ok(
      out.providers.find((item) => item.name === 'Sana').bio.includes('Twelve years'),
      'the profile is shown',
    );
    const times = (await shop('GET', `/times?providerId=${sana.id}&productId=${cut.id}`)).json;
    eq(times.price, 3000, 'the price for this person');
    eq(times.duration, 60, 'the time it takes');
    ok(
      times.days.some((item) => item.slots.length),
      'there are free times',
    );
    today = (await admin('GET', '')).json.today;
    tomorrow = addDays(today, 1);
    eq(
      times.days.find((item) => item.day === tomorrow).slots[0].start,
      '09:00',
      'tomorrow starts when she opens',
    );
    eq(
      (await shop('GET', `/times?providerId=${sana.id}&productId=${colour.id}x`)).status,
      404,
      'not offered',
    );
  });

  await step(page, 'a service shows Book instead of Add to cart on its product page', async () => {
    await page.context().clearCookies();
    await go(
      page,
      `/product/${(await api.call('GET', `/admin/products/${cut.id}`)).json.product.slug}`,
    );
    await page.getByTestId('service-info').waitFor();
    eq(await page.getByRole('button', { name: 'Add to cart' }).count(), 0, 'no cart button');
    await snap('shop-service-page');
    await page.getByTestId('book-this').click();
    await page.getByTestId('step-time').waitFor(); // the service is chosen, and only one person does it: that step is skipped
  });

  await step(page, 'a shopper books: service, person, time, details, confirmation', async () => {
    await go(page, '/');
    await page.getByTestId('header-book').click();
    await page.getByTestId('step-service').waitFor();
    await snap('book-1-service');
    await page.getByTestId(`service-Hair colour ${RUN}`).click();
    await page.getByTestId('step-provider').waitFor();
    ok(
      (await page.getByTestId('provider-Zoya').innerText()).includes('Rs'),
      'the price is on the card',
    );
    ok(
      (await page.getByTestId('provider-Sana').innerText()).includes('Twelve years of cuts'),
      'and the profile',
    );
    await snap('book-2-person');
    await page.getByTestId('provider-Sana').getByTestId('choose-provider').click();
    await page.getByTestId('step-time').waitFor();
    await page.getByTestId(`day-${tomorrow}`).click();
    await page.getByTestId('time-10:00').click();
    await snap('book-3-time');
    await page.getByTestId('step-details').waitFor();
    ok(
      (await page.getByTestId('summary-when').innerText()).includes('10:00 am'),
      'the summary shows the time',
    );
    await page.getByTestId('book-name').fill(customer.name);
    await page.getByTestId('book-phone').fill(customer.phone);
    await page.getByTestId('book-email').fill(customer.email);
    ok(
      (await page.getByTestId('policy').innerText()).includes('hours before'),
      'the cancellation rule is shown',
    );
    ok(await page.getByTestId('pay-cod').isChecked(), 'pay at the store is the first choice');
    await snap('book-4-details');
    await page.getByTestId('book-confirm').click();
    await page.getByTestId('appointment-page').waitFor();
    eq(await page.getByTestId('appointment-title').innerText(), 'You are booked in', 'confirmed');
    ok((await page.getByTestId('appointment-when').innerText()).includes('10:00 am'), 'the time');
    await snap('book-5-confirmed');
    const number = decodeURIComponent(new URL(page.url()).pathname.split('/').pop());
    booked = {
      number,
      id: rows(
        `SELECT a.id FROM appointments a JOIN orders o ON o.id = a.order_id WHERE o.order_number = '${number}'`,
      )[0].id,
    };
    eq(
      rows(`SELECT total FROM orders WHERE order_number = '${number}'`)[0].total,
      6000,
      'the order carries the price',
    );
  });

  await step(page, 'the same time cannot be booked twice, and the shopper is told', async () => {
    const body = {
      productId: colour.id,
      providerId: sana.id,
      day: tomorrow,
      start: '10:30', // inside the 2-hour booking above
      paymentMethod: 'cod',
      customer: { name: 'Second Person', email: `second.${RUN}@example.com`, phone: '03005550143' },
    };
    const refused = await shop('POST', '', body);
    eq(refused.status, 409, `refused: ${JSON.stringify(refused.json)}`);
    ok(/no longer free|just taken/.test(refused.json.error), 'and told why');
    eq((await shop('POST', '', { ...body, start: '12:00' })).status, 201, 'right after it is fine');
    eq(
      (await shop('POST', '', { ...body, providerId: zoya.id, start: '10:30' })).status,
      201,
      'another person, same time',
    );
    const times = (await shop('GET', `/times?providerId=${sana.id}&productId=${cut.id}`)).json;
    ok(
      !times.days
        .find((item) => item.day === tomorrow)
        .slots.some((slot) => slot.start === '10:00'),
      'the booked time is gone from the list',
    );
    eq(
      (await shop('POST', '', { ...body, paymentMethod: 'cash' })).status,
      400,
      'a payment choice is needed',
    );
    eq(
      (await shop('POST', '', { ...body, start: '12:07' })).status,
      400,
      'times are on 5-minute marks',
    );
  });

  await step(
    page,
    'a guest finds the booking with its number and phone, and others cannot',
    async () => {
      const found = await shop('POST', '/lookup', { number: booked.number, phone: customer.phone });
      eq(found.status, 200, 'found');
      eq(found.json.item.service, `Hair colour ${RUN}`, 'the right one');
      eq(
        (await shop('POST', '/lookup', { number: booked.number, phone: '03009999999' })).status,
        404,
        'wrong phone',
      );
      eq((await shop('GET', `/${booked.id}`)).status, 404, 'no proof, no booking');
      await signOut();
      await go(page, `/appointments?number=${booked.number}`);
      await page.getByTestId('appointment-lookup').waitFor();
      eq(
        await page.getByTestId('lookup-number').inputValue(),
        booked.number,
        'the number from the email is filled in',
      );
      await page.getByTestId('lookup-phone').fill(customer.phone);
      await page.getByRole('button', { name: 'Find my appointment' }).click();
      await page.getByTestId('appointment-page').waitFor();
      await snap('book-6-find');
    },
  );

  await step(page, 'the shopper moves the booking inside the free window', async () => {
    await page.getByTestId('appointment-move').click();
    await page.getByTestId('move-panel').waitFor();
    await page.getByTestId('move-panel').getByTestId(`day-${tomorrow}`).click();
    await page.getByTestId('time-14:00').click();
    await snap('book-7-move');
    await page.getByTestId('move-confirm').click();
    await page.waitForFunction(() => document.body.innerText.includes('2:00 pm'));
    eq(
      rows(`SELECT start_time FROM appointments WHERE id = '${booked.id}'`)[0].start_time,
      '14:00',
      'moved',
    );
    eq(
      rows(`SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = '${booked.id}'`)[0]
        .n,
      24,
      'its minutes moved too',
    );
    const old = (await shop('GET', `/times?providerId=${sana.id}&productId=${cut.id}`)).json;
    ok(
      old.days.find((item) => item.day === tomorrow).slots.some((slot) => slot.start === '10:00'),
      '10:00 is free again',
    );
  });

  await step(page, 'the store sees the day by person and who is booked', async () => {
    await adminLogin(page);
    await go(page, '/admin/appointments');
    await page.getByTestId('calendar').waitFor();
    await page.locator('input[aria-label="Go to a day"]').fill(tomorrow);
    await page.getByTestId('lane-Sana').waitFor();
    const lane = page.getByTestId('lane-Sana');
    ok((await lane.innerText()).includes('Hina Salon'), 'the customer is on the calendar');
    ok((await lane.getByTestId('free-time').count()) > 0, 'free time is shown');
    ok(
      (await page.getByTestId('lane-Zoya').innerText()).includes('Second Person'),
      'the other person has theirs',
    );
    await snap('admin-calendar');
  });

  await step(
    page,
    'the store opens a booking, marks the customer as visited, and sees their history',
    async () => {
      await page
        .getByTestId('lane-Sana')
        .getByTestId('appointment-row')
        .filter({ hasText: 'Hina Salon' })
        .click();
      await page.getByTestId('appointment-detail').waitFor();
      await page.getByTestId('appointment-detail').locator('a[href^="tel:"]').waitFor(); // the phone is shown
      await snap('admin-appointment');
      await page.getByTestId('mark-visited').click();
      await page.getByTestId('mark-visited').waitFor({ state: 'detached' }); // the buttons give way to the result once it is saved
      eq(
        rows(`SELECT status FROM appointments WHERE id = '${booked.id}'`)[0].status,
        'completed',
        'completed',
      );
      eq(
        rows(
          `SELECT o.status FROM orders o JOIN appointments a ON a.order_id = o.id WHERE a.id = '${booked.id}'`,
        )[0].status,
        'delivered',
        'the order is delivered',
      );
      const detail = (await admin('GET', `/item/${booked.id}`)).json;
      eq(detail.history.visits, 0, 'history counts the other visits (none yet)');
    },
  );

  await step(page, 'the store books a walk-in, and cannot book a taken time', async () => {
    await page.keyboard.press('Escape');
    await page.getByTestId('new-booking').click();
    await page.getByTestId('booking-panel').waitFor();
    await pickSelect(page, 'Service', `Haircut ${RUN}`);
    await pickSelect(page, 'Stylist', 'Sana');
    await page.getByTestId('booking-times').waitFor();
    await page.getByTestId('booking-times').getByRole('button', { name: '9:00 am' }).click();
    await page.getByTestId('booking-name').fill('Walk In');
    await page.getByTestId('booking-phone').fill('03005550177');
    await snap('admin-new-booking');
    await page.getByTestId('booking-save').click();
    await page.getByText('Booked Walk In').first().waitFor();
    const row = rows(
      `SELECT a.source, a.day, a.start_time FROM appointments a JOIN orders o ON o.id = a.order_id WHERE o.customer_name = 'Walk In'`,
    )[0];
    eq(row.source, 'store', 'booked by the store');
    eq(row.start_time, '09:00', 'at the chosen time');
    const again = await admin('POST', '/book', {
      productId: cut.id,
      providerId: sana.id,
      day: row.day,
      start: '09:30',
      customer: { name: 'Clash', phone: '03005550178' },
    });
    eq(again.status, 409, 'a taken time is refused for the store too');
  });

  await step(page, 'did not come: a fee is kept and the customer history shows it', async () => {
    const walk = rows(
      `SELECT a.id FROM appointments a JOIN orders o ON o.id = a.order_id WHERE o.customer_name = 'Walk In'`,
    )[0].id;
    await admin('PUT', '', { noShowFeePercent: 50 });
    eq((await admin('POST', `/item/${walk}/status`, { status: 'no_show' })).status, 200, 'marked');
    eq(rows(`SELECT fee FROM appointments WHERE id = '${walk}'`)[0].fee, 1500, 'half of 3000');
    eq((await admin('POST', `/item/${walk}/status`, { status: 'booked' })).status, 200, 'undone');
    eq(rows(`SELECT fee FROM appointments WHERE id = '${walk}'`)[0].fee, 0, 'the fee goes with it');
    await admin('POST', `/item/${walk}/status`, { status: 'no_show' });
    await go(page, '/admin/appointments');
    await page.getByTestId('tab-bookings').click();
    await page.getByTestId('bookings').waitFor();
    await page.getByTestId('bookings-search').fill('Walk In');
    await page.getByTestId('booking-row').first().waitFor();
    ok(
      (await page.getByTestId('booking-row').first().innerText()).includes('Did not come'),
      'the list shows it',
    );
    await snap('admin-bookings');
    await page.getByTestId('booking-row').first().click();
    await page.getByTestId('appointment-detail').waitFor();
    await page.getByRole('button', { name: 'Undo, back to booked' }).click();
    await page.getByTestId('cancel-start').waitFor();
  });

  await step(
    page,
    'cancelling: free in time, with a fee when late, and the store can cancel with a reason',
    async () => {
      const day = addDays(today, 2);
      const book = (start, who) =>
        shop('POST', '', {
          productId: cut.id,
          providerId: sana.id,
          day,
          start,
          paymentMethod: 'cod',
          customer: {
            name: who,
            email: `${who.toLowerCase().replace(/\W/g, '')}.${RUN}@example.com`,
            phone: '03005550190',
          },
        });
      // free: the day after tomorrow is more than 4 hours away
      const free = (await book('11:00', 'Free Cancel')).json;
      const cancelled = await shop('POST', `/${free.id}/cancel`, {
        number: free.number,
        phone: '03005550190',
      });
      eq(cancelled.status, 200, `cancelled: ${JSON.stringify(cancelled.json)}`);
      eq(cancelled.json.item.fee, 0, 'no fee');
      eq(
        rows(`SELECT COUNT(*) AS n FROM appointment_cells WHERE appointment_id = '${free.id}'`)[0]
          .n,
        0,
        'the time is free again',
      );
      eq(
        (await shop('POST', `/${free.id}/cancel`, { number: free.number, phone: '03005550190' }))
          .status,
        400,
        'only once',
      );
      eq((await book('11:00', 'Takes It')).status, 201, 'and someone else can have it');
      // late: widen the free window so the booking is inside it
      await admin('PUT', '', { cancelHours: 336, lateFeePercent: 50 });
      const late = (await book('15:00', 'Late Cancel')).json;
      const lateOut = await shop('POST', `/${late.id}/cancel`, {
        number: late.number,
        phone: '03005550190',
      });
      eq(lateOut.json.item.fee, 1500, 'half of Sana price');
      const stuck = (await book('16:00', 'Too Late')).json;
      eq(
        (
          await shop('POST', `/${stuck.id}/move`, {
            number: stuck.number,
            phone: '03005550190',
            day,
            start: '17:00',
          })
        ).status,
        403,
        'inside the window the customer cannot move it',
      );
      await signOut();
      await go(page, `/appointment/${stuck.number}`);
      await page.getByTestId('appointment-phone').waitFor();
      await page.getByLabel('Phone').fill('03005550190');
      await page.getByRole('button', { name: 'Show my appointment' }).click();
      await page.getByTestId('late-note').waitFor();
      eq(await page.getByTestId('appointment-move').count(), 0, 'no Change time inside the window');
      await snap('book-late-note');
      await admin('PUT', '', { cancelHours: 4, lateFeePercent: 0 });
      // the store cancels with a reason and can move it
      const byStore = await admin('POST', `/item/${stuck.id}/cancel`, {
        reason: 'Stylist is unwell',
      });
      eq(byStore.status, 200, 'cancelled');
      eq(byStore.json.cancelReason, 'Stylist is unwell', 'the reason is kept');
      eq(byStore.json.fee, 0, 'the store never charges for its own cancellation');
      eq(
        (await admin('POST', `/item/${stuck.id}/status`, { status: 'completed' })).status,
        400,
        'a cancelled booking stays cancelled',
      );
      eq(
        rows(
          `SELECT o.status FROM orders o JOIN appointments a ON a.order_id = o.id WHERE a.id = '${stuck.id}'`,
        )[0].status,
        'cancelled',
        'the order follows',
      );
    },
  );

  await step(page, 'the shopper cancels from the page and is told what happens', async () => {
    const out = (
      await shop('POST', '', {
        productId: cut.id,
        providerId: sana.id,
        day: addDays(today, 3),
        start: '12:00',
        paymentMethod: 'cod',
        customer,
      })
    ).json;
    await signOut();
    await go(page, `/appointment/${out.number}`);
    await page.getByTestId('appointment-phone').waitFor();
    await page.getByLabel('Phone').fill(customer.phone);
    await page.getByRole('button', { name: 'Show my appointment' }).click();
    await page.getByTestId('appointment-cancel').click();
    await page.getByText('There is no charge').waitFor();
    await snap('book-cancel-confirm');
    await page.getByRole('button', { name: 'Cancel appointment' }).click();
    await page.waitForFunction(() =>
      document.body.innerText.includes('This appointment was cancelled'),
    );
    await page.getByTestId('book-again').waitFor();
    await snap('book-cancelled');
  });

  await step(
    page,
    'orders of appointments are changed under Appointments, not under Orders',
    async () => {
      const orderId = rows(`SELECT order_id FROM appointments WHERE id = '${booked.id}'`)[0]
        .order_id;
      const out = await api.call('PATCH', `/admin/orders/${orderId}/status`, {
        status: 'confirmed',
      });
      eq(out.status, 400, `refused: ${JSON.stringify(out.json)}`);
    },
  );

  await step(
    page,
    'a store that only offers bookings hides the shop and opens on booking',
    async () => {
      eq((await settings()).appointmentsOnly, false, 'both are sold by default');
      await adminLogin(page);
      await go(page, '/admin/appointments');
      await page.getByTestId('tab-rules').click();
      await page.getByRole('switch', { name: 'Only offer bookings' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByText('Settings saved').first().waitFor();
      eq((await settings()).appointmentsOnly, true, 'the shop knows');
      const refused = await api.call(
        'POST',
        '/orders',
        { items: [{ productId: first.id, quantity: 1 }], customer, paymentMethod: 'cod' },
        { auth: false },
      );
      eq(refused.status, 400, `an ordinary order is refused: ${JSON.stringify(refused.json)}`);
      ok(/only takes bookings/.test(refused.json.error), 'and the shopper is told why');
      eq(
        (
          await shop('POST', '', {
            productId: cut.id,
            providerId: sana.id,
            day: addDays(today, 4),
            start: '10:00',
            paymentMethod: 'cod',
            customer,
          })
        ).status,
        201,
        'bookings still work',
      );
      await signOut();
      await go(page, '/');
      await page.waitForURL(/\/book$/);
      await page.getByTestId('step-service').waitFor();
      eq(await page.getByRole('button', { name: /^Cart/ }).count(), 0, 'no cart button');
      eq(await page.locator('.main-nav').count(), 0, 'no catalogue links');
      eq(await page.getByPlaceholder(/Phones/).count(), 0, 'no search');
      for (const path of ['/shop', '/deals', '/cart', '/checkout']) {
        await go(page, path);
        await page.waitForURL(/\/book$/);
      }
      await snap('book-services-only');
      await admin('PUT', '', { servicesOnly: false });
      eq((await settings()).appointmentsOnly, false, 'turned off again, the shop is back');
    },
  );

  await step(
    page,
    'deleting a service that has bookings archives it and keeps the bookings',
    async () => {
      const open = rows(
        `SELECT id, day FROM appointments WHERE product_id = '${cut.id}' AND status = 'booked' LIMIT 1`,
      )[0];
      ok(open, 'a booking of this service is still open');
      const out = await api.call('DELETE', `/admin/products/${cut.id}`);
      eq(out.status, 200, 'accepted');
      eq(out.json.archived, true, 'archived, not deleted');
      ok(
        rows(`SELECT archived_at FROM products WHERE id = '${cut.id}'`)[0].archived_at,
        'still there, marked',
      );
      eq(
        rows(`SELECT is_active FROM products WHERE id = '${cut.id}'`)[0].is_active,
        0,
        'and hidden',
      );
      const names = async (query) =>
        (await api.call('GET', `/admin/products?limit=50&${query}`)).json.items.map(
          (item) => item.name,
        );
      ok(!(await names('')).includes(cut.name), 'out of the normal product list');
      ok((await names('quick=archived')).includes(cut.name), 'in the Archived view');
      ok(
        !(await shop('GET', '')).json.services.some((item) => item.id === cut.id),
        'no longer offered to shoppers',
      );
      eq((await shop('GET', `/services/${cut.id}/providers`)).status, 404, 'and cannot be booked');
      ok(
        !(await admin('GET', '/services')).json.items.some((item) => item.id === cut.id),
        'not in the Services tab either',
      );
      const moved = await admin('POST', `/item/${open.id}/move`, { day: open.day, start: '19:30' });
      eq(
        moved.status,
        200,
        `an existing booking can still be moved: ${JSON.stringify(moved.json)}`,
      );
      eq(
        (await admin('GET', `/item/${open.id}`)).json.service,
        cut.name,
        'and still shows its service',
      );
      // showing it again brings it back
      const product = (await api.call('GET', `/admin/products/${cut.id}`)).json.product;
      const back = await api.call('PUT', `/admin/products/${cut.id}`, {
        ...product,
        is_active: true,
      });
      eq(back.status, 200, `saved: ${JSON.stringify(back.json)}`);
      eq(
        rows(`SELECT archived_at FROM products WHERE id = '${cut.id}'`)[0].archived_at,
        null,
        'out of the archive',
      );
      ok(
        (await shop('GET', '')).json.services.some((item) => item.id === cut.id),
        'offered again',
      );
    },
  );

  await step(page, 'switched off again: nothing is lost, nothing is offered', async () => {
    const before = rows('SELECT COUNT(*) AS n FROM appointments')[0].n;
    sql('UPDATE store_appointments SET enabled = 0;');
    eq((await settings()).appointments, false, 'a normal shop');
    eq((await api.call('GET', '/admin/appointments')).status, 404, 'the admin page is gone');
    eq((await shop('GET', '')).status, 404, 'shoppers cannot book');
    eq((await shop('POST', '', {})).status, 404, 'nor post');
    eq(rows('SELECT COUNT(*) AS n FROM appointments')[0].n, before, 'the bookings are kept');
    await go(page, '/');
    eq(await page.getByTestId('header-book').count(), 0, 'no Book now button');
    // back on: everything is still there
    sql('UPDATE store_appointments SET enabled = 1;');
    eq(
      (await admin('GET', '/providers')).json.items.length >= 2,
      true,
      'the people are still there',
    );
    // leave the store as it was found
    sql('UPDATE store_appointments SET enabled = 0;');
    sql(
      "DELETE FROM appointments; DELETE FROM providers; DELETE FROM bookable_services; DELETE FROM store_appointments; DELETE FROM orders WHERE address = 'Appointment at the store';",
    );
    sql(`DELETE FROM products WHERE id IN ('${cut.id}', '${colour.id}');`); // they were archived: take them out for good
    eq(BASE.length > 0, true, 'done');
  });
});
