// Couriers: turns on PostEx, TCS and Leopards in Practice mode (no real account needed), then books parcels so every tab of the
// Couriers page has something: on the way, delivered with cash to collect, cash already settled, a failed delivery, returns waiting
// and returns received back. Practice parcels never leave the shop.
import { DEMO_MAIL, PASSWORDS, must } from './lib.mjs';

const GULBERG = { lat: 31.5139, lng: 74.3436 };

export async function runCouriers({ client, admin, ctx, R: report }) {
  const { flags } = ctx;
  report.heading('Couriers (Practice mode)');

  await report.step('PostEx, TCS and Leopards turned on in Practice mode', async () => {
    for (const [id, isDefault] of [
      ['postex', true],
      ['tcs', false],
      ['leopards', false],
    ])
      must(
        await admin('PUT', `/admin/couriers/${id}`, {
          enabled: true,
          mode: 'mock',
          is_default: isDefault,
          settings: id === 'postex' ? {} : { origin_city: 'Lahore' },
        }),
        `${id} set up`,
      );
    return 'PostEx is the default';
  });

  const person = async (name, slug, phone, city = 'Lahore') => {
    const email = `${slug}${DEMO_MAIL}`;
    let token = await client.login(email, PASSWORDS.customer);
    if (!token)
      token = must(
        await client.call('POST', '/auth/register', {
          name,
          email,
          phone,
          password: PASSWORDS.customer,
          address: `${phone.slice(-3)} Model Town`,
          city,
        }),
        `account for ${name}`,
      ).token;
    return { who: { name, email, phone }, token, city };
  };
  const place = async (item, specs, pay = 'cod') => {
    const items = await Promise.all(
      specs.map(async ([name, size, color, qty = 1]) => ({
        variantId: (await ctx.variant(name, size, color)).id,
        qty,
      })),
    );
    const result = await client.call(
      'POST',
      '/orders',
      {
        customer: item.who,
        shipping: { address: `${item.who.phone.slice(-3)} Model Town`, city: item.city },
        paymentMethod: pay,
        items,
        ...(flags.branches ? { fulfilment: { method: 'delivery', ...GULBERG } } : {}),
      },
      item.token,
    );
    return must(result, `order for ${item.who.name}`).order;
  };
  const book = async (order, courier) => {
    const currentMust = must(
      await admin('POST', `/admin/orders/${order.id}/ship`, { courier }),
      `${order.order_number} booked with ${courier}`,
    );
    return currentMust.shipment || currentMust.shipments?.[0] || currentMust;
  };
  const shipmentOf = async (order) => {
    const currentOrder = must(await admin('GET', `/admin/orders/${order.id}`), 'order').order;
    return (
      (currentOrder.shipments || []).find((shipment) => !['cancelled'].includes(shipment.status)) ||
      currentOrder.shipments?.[0]
    );
  };
  const move = async (order, ...words) => {
    const shipment = await shipmentOf(order);
    for (const status of words)
      must(
        await admin('POST', `/admin/couriers/shipments/${shipment.id}/advance`, { status }),
        `${order.order_number}: ${status}`,
      );
    return shipment;
  };

  const zain = await person('Zain Malik', 'zain.malik', '03005550111');
  const noor = await person('Noor Fatima', 'noor.fatima', '03005550112', 'Karachi');
  const bilal = await person('Bilal Ahmed', 'bilal.ahmed', '03005550113', 'Islamabad');
  const maha = await person('Maha Siddiqui', 'maha.siddiqui', '03005550114', 'Faisalabad');
  const tee = ['Classic Cotton Tee', 'M', 'White'];
  const tote = ['Canvas Tote Bag'];
  const earbuds = ['Volt Wireless Earbuds'];
  const bank = ['Kito Power Bank 20000'];

  await report.step('PostEx: cash on delivery, out for delivery today', async () => {
    const currentPlace = await place(zain, [[...tee, 2], tote]);
    await book(currentPlace, 'postex');
    await move(currentPlace, 'Picked up', 'In transit', 'Out for delivery');
    return currentPlace.order_number;
  });
  await report.step(
    'TCS: delivered, cash collected and waiting to be paid to the shop',
    async () => {
      const currentPlace = await place(noor, [[...tee, 1], tote]);
      await book(currentPlace, 'tcs');
      await move(currentPlace, 'Picked up', 'Out for delivery', 'Delivered');
      return currentPlace.order_number;
    },
  );
  await report.step('Leopards: delivered and the cash already settled', async () => {
    const currentPlace = await place(noor, [earbuds]);
    await book(currentPlace, 'leopards');
    const currentMove = await move(currentPlace, 'Out for delivery', 'Delivered');
    must(
      await admin('POST', '/admin/couriers/cod/settle', { ids: [currentMove.id] }),
      'settle cash',
    );
    return currentPlace.order_number;
  });
  await report.step('PostEx: first delivery attempt failed (customer not available)', async () => {
    const currentPlace = await place(bilal, [tote]);
    await book(currentPlace, 'postex');
    await move(
      currentPlace,
      'Picked up',
      'Out for delivery',
      'Delivery attempt failed: customer not available',
    );
    return currentPlace.order_number;
  });
  await report.step('TCS: coming back to the shop (shows in Returns)', async () => {
    const currentPlace = await place(bilal, [[...tee, 1]]);
    await book(currentPlace, 'tcs');
    await move(
      currentPlace,
      'Out for delivery',
      'Delivery attempt failed: customer not available',
      'Return in process',
    );
    return currentPlace.order_number;
  });
  await report.step('Leopards: returned and received back, stock restored', async () => {
    const currentPlace = await place(maha, [bank]);
    await book(currentPlace, 'leopards');
    const currentMove = await move(
      currentPlace,
      'Out for delivery',
      'Delivery attempt failed: refused',
      'Return in process',
      'Returned to shipper',
    );
    must(
      await admin('POST', `/admin/couriers/shipments/${currentMove.id}/receive-return`),
      'receive return',
    );
    return currentPlace.order_number;
  });
  await report.step('PostEx: paid by bank transfer, proof approved, on the way', async () => {
    const currentPlace = await place(maha, [earbuds, tote], 'bank_transfer');
    must(
      await admin('POST', `/admin/orders/${currentPlace.id}/payment/paid`, {
        note: 'Seen in the bank app',
      }),
      'paid',
    );
    await book(currentPlace, 'postex');
    await move(currentPlace, 'Picked up', 'In transit');
    return currentPlace.order_number;
  });
  await report.step('TCS: just booked, not picked up yet', async () => {
    const currentPlace = await place(zain, [bank]);
    await book(currentPlace, 'tcs');
    return currentPlace.order_number;
  });
  await report.step('Waiting to be booked: a cash order with no courier yet', async () => {
    const currentPlace = await place(maha, [['Hydrating Face Cream 50ml']]);
    return currentPlace.order_number;
  });
}
