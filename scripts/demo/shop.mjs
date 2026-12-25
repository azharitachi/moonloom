// Shoppers: accounts, orders in every status, branch pickup and delivery, coupons, returns, prescriptions.
import { DEMO_MAIL, MAIL, PASSWORDS, must, samplePrescription } from './lib.mjs';

const GULBERG = { lat: 31.5139, lng: 74.3436 };
const DHA = { lat: 31.4697, lng: 74.4088 };
const RX_FIELDS = (patientName) => ({
  patientName,
  patientPhone: '0300 5550199',
  doctorName: 'Ahmed Raza',
  doctorReg: 'PMDC-4411',
});

export async function runShop({ client, admin, ctx, R: report }) {
  const { flags } = ctx;
  const SHIP = { address: '14 Canal View', city: 'Lahore' };

  // [name, size, colour, qty] -> [{ variantId, qty }]
  const cart = async (specs) =>
    Promise.all(
      specs.map(async ([name, size, color, qty = 1]) => ({
        variantId: (await ctx.variant(name, size, color)).id,
        qty,
      })),
    );
  // delivery near a branch, or pickup at one (only when the store has branches switched on)
  const fulfil = (kind, branch) => {
    if (!flags.branches) return undefined;
    if (kind === 'pickup') return { method: 'pickup', branchId: ctx.branches[branch].id };
    return { method: 'delivery', ...(branch === 'dha' ? DHA : GULBERG) };
  };
  const place = async ({ who, specs, pay = 'cod', fulfilment, coupon, token, extra = {} }) => {
    const result = await client.call(
      'POST',
      '/orders',
      {
        customer: who,
        shipping: SHIP,
        paymentMethod: pay,
        items: await cart(specs),
        ...(fulfilment ? { fulfilment } : {}),
        ...(coupon ? { couponCode: coupon } : {}),
        ...extra,
      },
      token,
    );
    return must(result, `order for ${who.name}`).order;
  };
  const advance = async (order, to) => {
    const path = ['confirmed', 'shipped', 'delivered'];
    for (const status of path.slice(0, path.indexOf(to) + 1)) {
      // a bank transfer order is only sent once the money is confirmed
      if (status === 'shipped' && order.payment_method === 'bank_transfer')
        must(
          await admin('POST', `/admin/orders/${order.id}/payment/paid`, {
            note: 'Seen in the bank app',
          }),
          `${order.order_number} paid`,
        );
      must(
        await admin('PATCH', `/admin/orders/${order.id}/status`, {
          status,
          ...(status === 'shipped'
            ? {
                tracking: {
                  carrier: 'TCS',
                  number: `TCS${order.order_number}`.replace(/[^A-Za-z0-9]/g, ''),
                },
              }
            : {}),
        }),
        `${order.order_number} -> ${status}`,
      );
    }
  };
  const cancel = async (order) =>
    must(
      await admin('PATCH', `/admin/orders/${order.id}/status`, { status: 'cancelled' }),
      'cancel',
    );

  const customer = async (name, slug, phone) => {
    const email = `${slug}${DEMO_MAIL}`;
    let token = await client.login(email, PASSWORDS.customer);
    if (!token) {
      const result = await client.call('POST', '/auth/register', {
        name,
        email,
        phone,
        password: PASSWORDS.customer,
        address: SHIP.address,
        city: SHIP.city,
      });
      token = must(result, `account for ${name}`).token;
    }
    return { who: { name, email, phone }, token };
  };

  report.heading('Shoppers and their orders');
  const sara = await customer('Sara Khan', 'sara.khan', '03005550101');
  const ali = await customer('Ali Raza', 'ali.raza', '03005550102');
  const hina = await customer('Hina Farooq', 'hina.farooq', '03005550103');

  await report.step('Sara: a delivered order, with tracking (Gulberg delivers)', async () => {
    const currentPlace = await place({
      ...sara,
      specs: [
        ['Classic Cotton Tee', 'M', 'White', 2],
        ['Canvas Tote Bag', null, null, 1],
      ],
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    await advance(currentPlace, 'delivered');
    return currentPlace.order_number;
  });
  await report.step('Sara: on its way (shipped), paid by bank transfer', async () => {
    const currentPlace = await place({
      ...sara,
      pay: 'bank_transfer',
      specs: [['Volt Wireless Earbuds'], ['Kito Power Bank 20000']],
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    await advance(currentPlace, 'shipped');
    return currentPlace.order_number;
  });
  await report.step('Sara: confirmed, a "two dates, one price" bundle deal', async () => {
    const currentPlace = await place({
      ...sara,
      specs: [
        ['Premium Dates 1kg', null, null, 2],
        ['Extra Virgin Olive Oil', '1L'],
      ],
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    await advance(currentPlace, 'confirmed');
    return currentPlace.order_number;
  });
  await report.step('Sara: waiting for you (pending)', async () => {
    const currentPlace = await place({
      ...sara,
      specs: [['Hydrating Face Cream 50ml'], ['Sunscreen SPF 50 100ml']],
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    return currentPlace.order_number;
  });
  await report.step('Sara: cancelled', async () => {
    const currentPlace = await place({
      ...sara,
      specs: [['Steel Water Bottle', '500ml', 'Black']],
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    await cancel(currentPlace);
    return currentPlace.order_number;
  });
  await report.step('Sara: a coupon order (WELCOME10)', async () => {
    const currentPlace = await place({
      ...sara,
      specs: [['Ceramic Dinner Set (16 pcs)']],
      coupon: 'WELCOME10',
      fulfilment: fulfil('delivery', 'gulberg'),
    });
    await advance(currentPlace, 'confirmed');
    return currentPlace.order_number;
  });
  await report.step('Hina: pickup at DHA with the Rs. 200 coupon (FLAT200)', async () => {
    const currentPlace = await place({
      ...hina,
      specs: [['Slim Denim Jeans', 'M', 'Blue']],
      coupon: 'FLAT200',
      fulfilment: fulfil('pickup', 'DHA Branch'),
    });
    await advance(currentPlace, 'confirmed');
    return currentPlace.order_number;
  });
  await report.step('Hina: pickup at Johar Town (a pickup-only branch)', async () => {
    const currentPlace = await place({
      ...hina,
      specs: [['Hair Oil 250ml', '250ml']],
      fulfilment: fulfil('pickup', 'Johar Town Branch'),
    });
    return currentPlace.order_number;
  });
  await report.step(
    'A guest (no account): pending order you can track with the number and phone',
    async () => {
      const currentPlace = await place({
        who: { name: 'Imran Guest', email: `imran.guest${DEMO_MAIL}`, phone: '03005550101' },
        specs: [['Cough Syrup 100ml', null, null, 2], ['Vitamin C 1000mg (30 tablets)']],
        fulfilment: fulfil('delivery', 'dha'),
      });
      return `${currentPlace.order_number}, phone 0300 5550101`;
    },
  );
  await report.step(
    'An Urdu-named product, the long-named shawl and the big-ticket hub in orders',
    async () => {
      await advance(
        await place({
          ...hina,
          specs: [
            ['Honey Herbal Tea | شہد والی ہربل چائے'],
            [
              'Heritage Handloom Shawl, Hand-Woven Pure Wool With Natural Dyes, Limited Festival Collection 2026',
            ],
          ],
          fulfilment: fulfil('delivery', 'gulberg'),
        }),
        'delivered',
      );
      await place({
        ...ali,
        specs: [['Smart Home Hub Pro']],
        fulfilment: fulfil('delivery', 'dha'),
      });
    },
  );

  report.heading('Returns');
  let aliOrder;
  await report.step('Ali: a delivered order of three things', async () => {
    aliOrder = await place({
      ...ali,
      specs: [
        ['Winter Puffer Jacket', 'M', 'Black'],
        ['Slim Denim Jeans', 'L', 'Blue'],
        ['Everyday Sneakers', '42', 'Black'],
      ],
      fulfilment: fulfil('delivery', 'dha'),
    });
    await advance(aliOrder, 'delivered');
    aliOrder = must(await admin('GET', `/admin/orders/${aliOrder.id}`), 'order').order;
  });
  const asAli = client.as(ali.token);
  const ask = async (line, reason, note) => {
    must(
      await asAli('POST', `/account/orders/${aliOrder.id}/return`, {
        items: [{ id: line.id, qty: 1 }],
        reason,
        note,
      }),
      'return request',
    );
  };
  await report.step('Ali asks to return the jacket (wrong size): approved', async () => {
    await ask(aliOrder.items[0], 'Does not fit', 'Too tight in the shoulders.');
    const { id } = must(await asAli('GET', '/orders/mine'), 'mine')
      .items.find((item) => item.id === aliOrder.id)
      .returns.at(-1);
    must(
      await admin('PATCH', `/admin/orders/returns/${id}`, {
        action: 'approve',
        note: 'Send it back with the tags on.',
      }),
      'approve',
    );
  });
  await report.step(
    'Ali asks to return the jeans (changed my mind): refused with a reason',
    async () => {
      await ask(aliOrder.items[1], 'Changed my mind');
      const { id } = must(await asAli('GET', '/orders/mine'), 'mine')
        .items.find((item) => item.id === aliOrder.id)
        .returns.at(-1);
      must(
        await admin('PATCH', `/admin/orders/returns/${id}`, {
          action: 'reject',
          note: 'Worn items cannot be returned.',
        }),
        'reject',
      );
    },
  );
  await report.step('Ali asks to return the sneakers (damaged): left waiting for you', async () => {
    await ask(aliOrder.items[2], 'Damaged or defective', 'The sole is split.');
  });

  report.heading('Prescriptions (pharmacy)');
  if (!flags.rx) return report.skip('the Prescriptions add-on is off for this store');
  const pharm = async (number) => {
    const token = await client.login(`pharmacist${number}${MAIL}`, PASSWORDS.pharmacist);
    if (!token)
      throw new Error('pharmacist login failed: import the workbook (Pharmacists sheet) first');
    return client.as(token);
  };
  const rxUpload = async (token, name) =>
    must(
      await client.upload('/rx/uploads', RX_FIELDS(name), samplePrescription(), token),
      'prescription upload',
    );
  const review = async (as, id, body) =>
    must(await as('POST', `/pharmacist/prescriptions/${id}/review`, body), 'review');

  await report.step(
    'Sara uploads a prescription; Dr. Farah approves it; the amoxicillin order is confirmed',
    async () => {
      const up = await rxUpload(sara.token, 'Sara Khan');
      const currentPlace = await place({
        ...sara,
        specs: [['Amoxicillin 500mg Capsules']],
        fulfilment: fulfil('delivery', 'gulberg'),
        extra: { prescriptions: [{ id: up.id, token: up.token }] },
      });
      const as = await pharm(1);
      await review(as, up.id, { decision: 'approve', validDays: 90 });
      await advance(currentPlace, 'confirmed');
      return currentPlace.order_number;
    },
  );
  await report.step(
    'A guest uploads a prescription; Dr. Omar refuses it (unreadable); the order waits',
    async () => {
      const object = { name: 'Zainab Khan', email: `zainab${DEMO_MAIL}`, phone: '03005550104' };
      const up = await rxUpload(undefined, 'Zainab Khan');
      const currentPlace = await place({
        who: object,
        specs: [['Insulin Pen (needs a prescription)']],
        fulfilment: fulfil('delivery', 'gulberg'),
        extra: { prescriptions: [{ id: up.id, token: up.token }] },
      });
      await review(await pharm(2), up.id, {
        decision: 'reject',
        reason: 'The doctor registration number cannot be read. Please upload a clearer photo.',
      });
      return currentPlace.order_number;
    },
  );
  for (const [name, phone, product] of [
    ['Bilal Haider', '03005550105', 'Amoxicillin 500mg Capsules'],
    ['Noor Fatima', '03005550106', 'Insulin Pen (needs a prescription)'],
  ])
    await report.step(
      `${name}: prescription uploaded, waiting in the pharmacist's queue`,
      async () => {
        const up = await rxUpload(undefined, name);
        const currentPlace = await place({
          who: { name, email: `${name.split(' ')[0].toLowerCase()}${DEMO_MAIL}`, phone },
          specs: [[product]],
          fulfilment: fulfil('delivery', 'dha'),
          extra: { prescriptions: [{ id: up.id, token: up.token }] },
        });
        return currentPlace.order_number;
      },
    );
}
