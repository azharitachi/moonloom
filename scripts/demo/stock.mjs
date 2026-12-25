// Warehouses and branch stock: dated deliveries, requests in every state, a short delivery, write-offs, a stock count.
import { MAIL, PASSWORDS, day, must } from './lib.mjs';

export async function runStock({ client, admin, ctx, R: report }) {
  report.heading('Warehouses and stock');
  const { flags, branches, warehouses } = ctx;
  if (!flags.warehouses) return report.skip('the Warehouses add-on is off for this store');
  const central = warehouses['Central Warehouse'];
  const north = warehouses['North Warehouse'];
  if (!central || !north || !branches['Gulberg Branch'])
    return report.skip('the workbook places are missing: import full-store.xlsx first');
  const gul = branches['Gulberg Branch'];
  const dha = branches['DHA Branch'];
  const joh = branches['Johar Town Branch'];

  const signIn = async (email, password) => {
    const login = await client.login(email, password);
    if (!login) throw new Error(`${email} cannot sign in: import the workbook first`);
    return client.as(login);
  };
  const tC = await signIn(`store.central${MAIL}`, PASSWORDS.store);
  const tN = await signIn(`store.north${MAIL}`, PASSWORDS.store);
  const mG = await signIn(`manager.gulberg${MAIL}`, PASSWORDS.manager);
  const mD = await signIn(`manager.dha${MAIL}`, PASSWORDS.manager);
  const mJ = await signIn(`manager.johar${MAIL}`, PASSWORDS.manager);
  const id = async (name, size, color) => (await ctx.variant(name, size, color)).id;
  const ask = async (as, from, to, items, note) =>
    must(
      await as('POST', '/stock/transfers', {
        from_type: from.type || 'warehouse',
        from_id: from.id,
        to_type: to.type || 'branch',
        to_id: to.id,
        note,
        items: await Promise.all(
          items.map(async ([number, qty]) => ({ variant_id: await id(number), qty })),
        ),
      }),
      'transfer',
    ).transfer;
  const step = async (as, text, action, body = {}) =>
    must(await as('POST', `/stock/transfers/${text.id}/${action}`, body), action).transfer;
  const receipt = (as, place, supplier, reference, items) =>
    as('POST', '/stock/receipts', {
      loc_type: place.type,
      loc_id: place.id,
      supplier,
      reference,
      items,
    });

  await report.step(
    'Deliveries with expiry dates: healthy, expiring soon and a second batch',
    async () => {
      const rows = async (list) =>
        Promise.all(
          list.map(async ([number, qty, batch_no, days, unit_cost]) => ({
            variant_id: await id(number),
            qty,
            batch_no,
            expiry_date: day(days),
            unit_cost,
          })),
        );
      must(
        await receipt(
          tC,
          { type: 'warehouse', id: central.id },
          'Shifa Distributors',
          'INV-2201',
          await rows([
            ['Cetirizine 10mg Tablets', 400, 'CT-A1', 240, 70],
            ['Cetirizine 10mg Tablets', 120, 'CT-A0', 12, 68],
            ['Cough Syrup 100ml', 150, 'CS-77', 120, 140],
            ['Hydrating Face Cream 50ml', 90, 'FC-31', 20, 600],
            ['Premium Dates 1kg', 200, 'PD-9', 75, 900],
          ]),
        ),
        'central delivery',
      );
      must(
        await receipt(tN, { type: 'warehouse', id: north.id }, 'Punjab Grain Traders', 'INV-0912', [
          {
            variant_id: await id('Bulk Rice 25kg Sack'),
            qty: 80,
            batch_no: 'RC-5',
            expiry_date: day(300),
            unit_cost: 7200,
          },
        ]),
        'north delivery',
      );
      must(
        await receipt(mG, { type: 'branch', id: gul.id }, 'Local market', 'CASH-14', [
          {
            variant_id: await id('Premium Dates 1kg'),
            qty: 12,
            batch_no: 'LOC-1',
            expiry_date: day(6),
            unit_cost: 950,
          },
        ]),
        'branch delivery',
      );
      return 'the Expiry tab shows batches 6, 12 and 20 days from expiry';
    },
  );

  const tr = {};
  await report.step(
    'Requests in every state: waiting, approved, on the way, received, short, refused, cancelled',
    async () => {
      const centralRef = { id: central.id };
      tr.waiting = await ask(
        mG,
        centralRef,
        { id: gul.id },
        [['Bulk Rice 25kg Sack', 20]],
        'Rice is finished on the shelf',
      );
      const refused = await ask(
        mD,
        centralRef,
        { id: dha.id },
        [['Cetirizine 10mg Tablets', 60]],
        'Flu season',
      );
      await step(tC, refused, 'reject', { note: 'Wait for the new batch next week' });
      const approved = await ask(
        mJ,
        centralRef,
        { id: joh.id },
        [
          ['Cough Syrup 100ml', 30],
          ['Cetirizine 10mg Tablets', 40],
        ],
        'Weekly top-up',
      );
      await step(tC, approved, 'approve', {});
      const onTheWay = await ask(
        mD,
        centralRef,
        { id: dha.id },
        [['Premium Dates 1kg', 40]],
        'Eid orders',
      );
      await step(tC, onTheWay, 'approve', {});
      await step(tC, onTheWay, 'dispatch');
      const done = await ask(
        mG,
        centralRef,
        { id: gul.id },
        [['Hydrating Face Cream 50ml', 25]],
        'Display restock',
      );
      await step(tC, done, 'approve', {});
      await step(tC, done, 'dispatch');
      await step(mG, done, 'receive', {});
      const short = await ask(
        mG,
        centralRef,
        { id: gul.id },
        [['Cough Syrup 100ml', 40]],
        'Winter coughs',
      );
      await step(tC, short, 'approve', {});
      await step(tC, short, 'dispatch');
      await step(mG, short, 'receive', {
        items: [{ variant_id: await id('Cough Syrup 100ml'), qty: 34 }],
        note: 'Two boxes arrived crushed',
      });
      const cancelled = await ask(
        mJ,
        centralRef,
        { id: joh.id },
        [['Bulk Rice 25kg Sack', 5]],
        'Asked by mistake',
      );
      await step(mJ, cancelled, 'cancel');
      return 'waiting, approved, dispatched, received, short, refused, cancelled';
    },
  );

  await report.step(
    'The storekeeper sends stock without being asked; the north warehouse is topped up',
    async () => {
      const push = await ask(
        tC,
        { id: central.id },
        { id: gul.id },
        [['Cetirizine 10mg Tablets', 50]],
        'Sent ahead of the rush',
      );
      await step(tC, push, 'dispatch');
      await step(mG, push, 'receive', {});
      const w2w = await ask(
        tC,
        { id: central.id },
        { type: 'warehouse', id: north.id },
        [['Premium Dates 1kg', 60]],
        'Balance the warehouses',
      );
      await step(tC, w2w, 'dispatch');
      await step(tN, w2w, 'receive', {});
    },
  );

  await report.step(
    'Write-offs: waiting for you, approved, refused, and a small one that approves itself',
    async () => {
      must(
        await admin('PUT', '/stock/settings', { writeoff_limit: 500, warn_days: 30 }),
        'settings',
      );
      const batches = async (place, name) =>
        must(
          await admin(
            'GET',
            `/stock/batches?loc_type=${place.type}&loc_id=${place.id}&variant_id=${await id(name)}`,
          ),
          'batches',
        ).items;
      const near = (await batches({ type: 'branch', id: gul.id }, 'Premium Dates 1kg')).find(
        (item) => item.batch_no === 'LOC-1',
      );
      must(
        await mG('POST', '/stock/adjustments', {
          variant_id: await id('Premium Dates 1kg'),
          batch_id: near.id,
          qty: 4,
          reason: 'expired',
          bearer: 'supplier',
          note: 'Boxes gone soft in the heat',
        }),
        'expired write-off',
      );
      const dmg = must(
        await mD('POST', '/stock/adjustments', {
          variant_id: await id('Volt Wireless Earbuds'),
          qty: 2,
          reason: 'damaged',
          bearer: 'store',
          note: 'Dropped on the floor',
        }),
        'damaged',
      ).adjustment;
      must(await admin('POST', `/stock/adjustments/${dmg.id}/approve`), 'approve');
      const lost = must(
        await mJ('POST', '/stock/adjustments', {
          variant_id: await id('Canvas Tote Bag'),
          qty: 3,
          reason: 'lost',
          bearer: 'store',
        }),
        'lost',
      ).adjustment;
      must(
        await admin('POST', `/stock/adjustments/${lost.id}/reject`, {
          note: 'Please recount the shelf first',
        }),
        'reject',
      );
      const small = must(
        await mG('POST', '/stock/adjustments', {
          variant_id: await id('Hair Oil 250ml', '250ml'),
          qty: 2,
          reason: 'damaged',
          bearer: 'store',
        }),
        'small',
      ).adjustment;
      return `a Rs. ${small.value} write-off is under the Rs. 500 limit: ${small.status}`;
    },
  );

  await report.step('A stock count at Johar Town finds a difference', async () => {
    must(
      await mJ('POST', '/stock/counts', {
        note: 'Monthly count',
        items: [{ variant_id: await id('Non-stick Fry Pan 28cm'), counted: 2 }],
      }),
      'count',
    );
  });
}
