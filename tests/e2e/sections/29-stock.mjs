import { execFileSync } from 'node:child_process';
import {
  REPORT,
  RUN,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  pickSelect,
  section,
  step,
  toastSeen,
} from '../harness.mjs';

section('stock', async (page, browser) => {
  const STATE = process.env.E2E_STATE;
  if (!STATE) {
    console.log(
      '  (skipped: run through node tests/e2e/run.mjs, it needs to change the test database)',
    );
    return;
  }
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
        query,
      ],
      { stdio: 'ignore' },
    );
  const now = () => new Date().toISOString();
  const day = (number) => new Date(Date.now() + number * 86400000).toISOString().slice(0, 10);
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `Stock cat ${RUN}` })).json.category;
  const make = async (number, extra = {}) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Stock ${RUN} ${number}`,
        price: 1000,
        cost_price: 400,
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock: 0, price: '', ...extra }],
      })
    ).json.product;
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: { authorization: `Bearer ${text}` } });
  const login = async (email) =>
    (await api.call('POST', '/auth/login', { email, password: 'Passw0rd!x' }, { auth: false }))
      .json;
  const BR = (number) => ({
    name: `Stock ${number} ${RUN}`,
    address: `${number} Main Road`,
    city: 'Lahore',
    phone: '042 111 0000',
    lat: 31.52,
    lng: 74.35,
    delivers: true,
    pickup: true,
    radius_km: 10,
    delivery_fee: 100,
  });
  const placeRaw = (items, branchId, extra = {}) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Stock Buyer', email: `sb.${RUN}@example.com`, phone: '03001230001' },
        shipping: { address: '3 Some Street', city: 'Lahore' },
        paymentMethod: 'cod',
        items,
        fulfilment: { method: 'pickup', branchId },
        ...extra,
      },
      { auth: false },
    );
  const vid = (product) => product.variants[0].id;
  let branchA;
  let branchB;
  let W1;
  let W2;
  let p1;
  let p2;
  let whs;
  let tA;
  let tB;
  let tW;
  let tr;
  const levels = async (callback, type, id, query) =>
    (
      await callback(
        'GET',
        `/stock/stock?loc_type=${type}&loc_id=${id}&q=${encodeURIComponent(query)}&limit=50`,
      )
    ).json.items;
  const stockOf = async (text, type, id, item) =>
    (await levels(text, type, id, `Stock ${RUN}`)).find((entry) => entry.variant_id === vid(item))
      ?.stock;
  const adm = (match, item, value) => api.call(match, item, value);
  const batches = async (type, id, item) =>
    (await adm('GET', `/stock/batches?loc_type=${type}&loc_id=${id}&variant_id=${vid(item)}`)).json
      .items;

  await step(
    page,
    'warehouses are off by default: nothing is shown and nothing can be added',
    async () => {
      const currentAdm = await adm('GET', '/admin/warehouses');
      eq(currentAdm.status, 200, 'page loads');
      eq(currentAdm.json.enabled, false, 'disabled');
      eq(
        (await adm('POST', '/admin/warehouses', { name: 'Central' })).status,
        404,
        'cannot add while off',
      );
      eq((await adm('GET', '/stock/me')).status, 404, 'stock api is off');
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      sql(
        `DELETE FROM store_warehouse; INSERT INTO store_warehouse (id, enabled, max_warehouses, updated_at) VALUES (1, 0, 2, '${now()}');`,
      );
      eq(
        (await adm('GET', '/admin/warehouses')).json.enabled,
        false,
        'switched off in the database: still off',
      );
    },
  );

  await step(
    page,
    'the owner switches warehouses on (limit 2): the first warehouse is the central one',
    async () => {
      p1 = await make('plain');
      p2 = await make('milk');
      branchA = (await adm('POST', '/admin/branches', BR('A'))).json.branch;
      branchB = (await adm('POST', '/admin/branches', BR('B'))).json.branch;
      ok(branchA && branchB, 'branches made');
      sql(`UPDATE store_warehouse SET enabled = 1;`);
      eq((await adm('GET', '/admin/warehouses')).json.enabled, true, 'on');
      eq((await adm('POST', '/admin/warehouses', { name: '' })).status, 400, 'name required');
      eq(
        (await adm('POST', '/admin/warehouses', { name: 'W', phone: 'abc' })).status,
        400,
        'bad phone',
      );
      let currentAdm = await adm('POST', '/admin/warehouses', {
        name: `Central ${RUN}`,
        code: 'cen',
        city: 'Lahore',
        address: 'Ring Road',
      });
      eq(currentAdm.status, 201, JSON.stringify(currentAdm.json));
      W1 = currentAdm.json.warehouse;
      eq(W1.is_central, true, 'first one is central');
      eq(W1.code, 'CEN', 'code in capitals');
      currentAdm = await adm('POST', '/admin/warehouses', { name: `Central ${RUN}` });
      eq(currentAdm.status, 409, 'duplicate name');
      currentAdm = await adm('POST', '/admin/warehouses', {
        name: `North ${RUN}`,
        city: 'Islamabad',
      });
      eq(currentAdm.status, 201, JSON.stringify(currentAdm.json));
      W2 = currentAdm.json.warehouse;
      eq(W2.is_central, false, 'second is not central');
      currentAdm = await adm('POST', '/admin/warehouses', { name: `Third ${RUN}` });
      eq(currentAdm.status, 403, 'plan limit');
      eq(currentAdm.json.details?.code, 'limit_reached', 'code');
      eq(
        (await api.call('GET', '/admin/warehouses', null, { auth: false })).status,
        401,
        'admin only',
      );
    },
  );

  await step(
    page,
    'logins: warehouse staff and branch managers each see only their own place',
    async () => {
      let currentAdm = await adm('POST', `/admin/warehouses/${W1.id}/staff`, {
        name: 'Wali Warehouse',
        email: `wali.${RUN}@example.com`,
        password: 'short',
      });
      eq(currentAdm.status, 400, 'weak password');
      currentAdm = await adm('POST', `/admin/warehouses/${W1.id}/staff`, {
        name: 'Wali Warehouse',
        email: `wali.${RUN}@example.com`,
        password: 'Passw0rd!x',
      });
      eq(currentAdm.status, 201, JSON.stringify(currentAdm.json));
      whs = currentAdm.json.user;
      eq(
        (
          await adm('POST', `/admin/warehouses/${W2.id}/staff`, {
            name: 'Dup',
            email: `wali.${RUN}@example.com`,
            password: 'Passw0rd!x',
          })
        ).status,
        409,
        'email taken',
      );
      await (
        await adm('POST', `/admin/branches/${branchA.id}/staff`, {
          name: 'Manager A',
          email: `mgra.${RUN}@example.com`,
          password: 'Passw0rd!x',
        })
      ).json.user;
      await (
        await adm('POST', `/admin/branches/${branchB.id}/staff`, {
          name: 'Manager B',
          email: `mgrb.${RUN}@example.com`,
          password: 'Passw0rd!x',
        })
      ).json.user;
      const lw = await login(`wali.${RUN}@example.com`);
      eq(lw.user.role, 'warehouse', 'role');
      tW = as(lw.token);
      tA = as((await login(`mgra.${RUN}@example.com`)).token);
      tB = as((await login(`mgrb.${RUN}@example.com`)).token);
      eq((await tW('GET', '/stock/me')).json.loc.id, W1.id, 'own warehouse');
      eq((await tA('GET', '/stock/me')).json.loc.id, branchA.id, 'own branch');
      eq(
        (await tW('GET', `/stock/stock?loc_type=warehouse&loc_id=${W2.id}`)).status,
        200,
        'the place in the request is ignored: staff always get their own',
      );
      eq(
        (await tW('GET', `/stock/stock?loc_type=warehouse&loc_id=${W2.id}`)).json.loc.id,
        W1.id,
        'still their own',
      );
      for (const item of ['/admin/products', '/admin/warehouses', '/admin/orders'])
        eq((await tW('GET', item)).status, 403, `warehouse staff blocked from ${item}`);
      eq((await tW('GET', '/branch/orders')).status, 403, 'not the branch app');
      eq((await api.call('GET', '/stock/me', null, { auth: false })).status, 401, 'signed out');
      const shopper = await api.call(
        'POST',
        '/auth/register',
        {
          name: 'Plain Shopper',
          email: `ps.${RUN}@example.com`,
          phone: '03005550123',
          password: 'Passw0rd!x',
        },
        { auth: false },
      );
      eq(
        (await as(shopper.json.token)('GET', '/stock/me')).status,
        403,
        'shoppers cannot use stock',
      );
    },
  );

  await step(
    page,
    'typing stock in is closed; the product can be marked "has expiry date"',
    async () => {
      const currentAdm = await adm('PUT', `/admin/branches/${branchA.id}/stock`, {
        items: [{ variantId: vid(p1), stock: 5 }],
      });
      eq(currentAdm.status, 409, JSON.stringify(currentAdm.json));
      eq(
        (await tA('PUT', '/branch/stock', { items: [{ variantId: vid(p1), stock: 5 }] })).status,
        409,
        'branch manager cannot type stock either',
      );
      eq(
        (await adm('GET', `/admin/products/${p2.id}/expiry`)).json.has_expiry,
        false,
        'off by default',
      );
      eq(
        (await adm('PUT', `/admin/products/${p2.id}/expiry`, { has_expiry: true })).json.has_expiry,
        true,
        'on',
      );
      eq(
        (await adm('PUT', `/admin/products/nope/expiry`, { has_expiry: true })).status,
        404,
        'unknown product',
      );
    },
  );

  await step(
    page,
    'receiving at the central warehouse: checks, batches with expiry, the movement history',
    async () => {
      const rc = (items, extra = {}, callback = adm) =>
        callback('POST', '/stock/receipts', {
          loc_type: 'warehouse',
          loc_id: W1.id,
          supplier: 'Acme Dairy',
          reference: 'INV-1',
          items,
          ...extra,
        });
      eq((await rc([])).status, 400, 'nothing to receive');
      eq((await rc([{ variant_id: vid(p1), qty: 0 }])).status, 400, 'zero quantity');
      eq((await rc([{ variant_id: vid(p1), qty: 1.5 }])).status, 400, 'not a whole number');
      eq((await rc([{ variant_id: 'nope', qty: 5 }])).status, 400, 'unknown item');
      let response = await rc([{ variant_id: vid(p2), qty: 20, batch_no: 'B1' }]);
      eq(response.status, 400, 'expiry product needs a date');
      ok(/expiry/i.test(response.json.error), response.json.error);
      eq(
        (await rc([{ variant_id: vid(p2), qty: 20, expiry_date: day(-3) }])).status,
        400,
        'already expired',
      );
      eq(
        (await rc([{ variant_id: vid(p2), qty: 20, expiry_date: '31/12/2027' }])).status,
        400,
        'date format',
      );
      response = await rc(
        [
          { variant_id: vid(p1), qty: 100, unit_cost: 300 },
          { variant_id: vid(p2), qty: 20, unit_cost: 150, batch_no: 'B-OLD', expiry_date: day(10) },
          { variant_id: vid(p2), qty: 40, unit_cost: 160, batch_no: 'B-NEW', expiry_date: day(30) },
        ],
        { update_cost: true },
      );
      eq(response.status, 201, JSON.stringify(response.json));
      eq(response.json.receipt.units, 160, 'units');
      ok(/^RC-/.test(response.json.receipt.number), 'receipt number');
      eq(await stockOf(adm, 'warehouse', W1.id, p1), 100, 'plain stock');
      eq(await stockOf(adm, 'warehouse', W1.id, p2), 60, 'expiry stock is the sum of batches');
      const bs = await batches('warehouse', W1.id, p2);
      eq(bs.length, 2, 'two batches');
      eq(bs[0].batch_no, 'B-OLD', 'the one that expires first is listed first');
      const full = (await adm('GET', `/admin/products/${p1.id}`)).json.product;
      eq(full.variants[0].cost_price, 300, '"update purchase price" changed the cost');
      const mv = (
        await adm(
          'GET',
          `/stock/movements?loc_type=warehouse&loc_id=${W1.id}&variant_id=${vid(p1)}`,
        )
      ).json;
      eq(mv.items.length, 1, 'one movement');
      eq(mv.items[0].kind, 'receive', 'kind');
      eq(mv.items[0].delta, 100, 'delta');
      response = await tW('POST', '/stock/receipts', {
        loc_type: 'warehouse',
        loc_id: W2.id,
        items: [{ variant_id: vid(p1), qty: 7 }],
      });
      eq(response.status, 201, 'warehouse staff receive at their own warehouse');
      eq(
        await stockOf(adm, 'warehouse', W1.id, p1),
        107,
        'at their own, whatever the request says',
      );
      eq(
        (await adm('GET', `/stock/receipts?loc_type=warehouse&loc_id=${W1.id}`)).json.items.length,
        2,
        'both receipts listed',
      );
      // a branch can receive straight from a supplier too
      response = await tA('POST', '/stock/receipts', {
        items: [{ variant_id: vid(p1), qty: 4 }],
        supplier: 'Local vendor',
      });
      eq(response.status, 201, 'direct to a branch is allowed');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 4, 'branch stock');
      eq(
        (await api.call('GET', `/products/${p1.slug}`, null, { auth: false })).json.product
          .variants[0].stock,
        4,
        'the shop total follows',
      );
    },
  );

  await step(
    page,
    'minimum levels and suggestions: the system suggests, the manager decides',
    async () => {
      let response = await tA('PUT', '/stock/levels', {
        items: [{ variant_id: vid(p1), min_qty: 10, target_qty: 5 }],
      });
      eq(response.status, 400, 'target below minimum');
      response = await tA('PUT', '/stock/levels', {
        items: [
          { variant_id: vid(p1), min_qty: 10, target_qty: 30 },
          { variant_id: vid(p2), min_qty: 10, target_qty: 25 },
        ],
      });
      eq(response.status, 200, JSON.stringify(response.json));
      response = await tA('GET', '/stock/suggestions');
      eq(response.status, 200, 'suggestions');
      eq(response.json.source.id, W1.id, 'central warehouse is the source');
      const s1 = response.json.items.find((item) => item.variant_id === vid(p1));
      eq(s1.suggested, 26, 'tops up to 30 from 4');
      eq(s1.source_stock, 107, 'shows what the warehouse has');
      eq(
        response.json.items.find((item) => item.variant_id === vid(p2)).suggested,
        25,
        'nothing in stock: ask for the full target',
      );
      eq((await tB('GET', '/stock/suggestions')).json.items.length, 0, 'branch B set no levels');
      eq(
        (
          await tB('PUT', '/stock/levels', {
            loc_type: 'branch',
            loc_id: branchA.id,
            items: [{ variant_id: vid(p1), min_qty: 1, target_qty: 2 }],
          })
        ).status,
        200,
        'B writes only its own levels',
      );
      eq(
        (await tA('GET', '/stock/suggestions')).json.items.find(
          (item) => item.variant_id === vid(p1),
        ).min_qty,
        10,
        'A is unchanged',
      );
    },
  );

  await step(
    page,
    'a branch requests stock: validation, then the warehouse approves less, sends it, the branch receives it short',
    async () => {
      // the request form lists the warehouses for a branch manager (it was empty: the list was only sent to the owner)
      const places = (await tA('GET', '/stock/me')).json.locations || [];
      ok(
        places.filter((place) => place.type === 'warehouse').length >= 2,
        'the branch manager is given the warehouses for the request form',
      );
      const bad = async (items, why, extra = {}) =>
        eq(
          (
            await tA('POST', '/stock/transfers', {
              from_type: 'warehouse',
              from_id: W1.id,
              to_type: 'branch',
              to_id: branchA.id,
              items,
              ...extra,
            })
          ).status,
          400,
          why,
        );
      await bad([], 'no items');
      await bad([{ variant_id: vid(p1), qty: 0 }], 'zero');
      await bad([{ variant_id: 'nope', qty: 2 }], 'unknown item');
      await bad([{ variant_id: vid(p1), qty: 2 }], 'a branch cannot send stock out', {
        from_type: 'branch',
        from_id: branchB.id,
      });
      eq(
        (
          await tA('POST', '/stock/transfers', {
            from_type: 'warehouse',
            from_id: W1.id,
            to_type: 'branch',
            to_id: branchB.id,
            items: [{ variant_id: vid(p1), qty: 2 }],
          })
        ).status,
        403,
        'A cannot ask for stock for B',
      );
      let response = await tA('POST', '/stock/transfers', {
        from_type: 'warehouse',
        from_id: W1.id,
        to_type: 'branch',
        to_id: branchA.id,
        note: 'Weekend rush',
        items: [
          { variant_id: vid(p1), qty: 26 },
          { variant_id: vid(p2), qty: 25 },
        ],
      });
      eq(response.status, 201, JSON.stringify(response.json));
      tr = response.json.transfer;
      eq(tr.status, 'requested', 'status');
      ok(/^TR-/.test(tr.number), 'number');
      eq(
        (await tA('GET', '/stock/suggestions')).json.items.find(
          (item) => item.variant_id === vid(p1),
        ).on_the_way,
        26,
        'suggestions count what is already asked for',
      );
      eq((await tB('GET', `/stock/transfers/${tr.id}`)).status, 404, "B cannot see A's request");
      eq(
        (await tA('POST', `/stock/transfers/${tr.id}/approve`, {})).status,
        403,
        'the asker cannot approve it',
      );
      eq(
        (await tW('POST', `/stock/transfers/${tr.id}/dispatch`)).status,
        409,
        'cannot send before approval',
      );
      response = await tW('POST', `/stock/transfers/${tr.id}/approve`, {
        items: [{ variant_id: vid(p1), qty: 99 }],
      });
      eq(response.status, 400, 'cannot approve more than asked');
      // the warehouse sees what it holds before deciding
      const seen = (await tW('GET', `/stock/transfers/${tr.id}`)).json.transfer;
      eq(
        seen.items.find((item) => item.variant_id === vid(p1)).available,
        107,
        'the sender sees what is in stock',
      );
      eq(
        (await tA('GET', `/stock/availability?warehouse=${W1.id}&ids=${vid(p1)}`)).json.items[
          vid(p1)
        ].stock,
        107,
        'the branch sees what the warehouse holds while asking',
      );
      // more than the warehouse holds cannot be approved
      const big = (
        await tA('POST', '/stock/transfers', {
          from_type: 'warehouse',
          from_id: W1.id,
          to_type: 'branch',
          to_id: branchA.id,
          items: [{ variant_id: vid(p1), qty: 500 }],
        })
      ).json.transfer;
      eq(
        (
          await tW('POST', `/stock/transfers/${big.id}/approve`, {
            items: [{ variant_id: vid(p1), qty: 500 }],
          })
        ).status,
        409,
        'cannot approve more than is in stock',
      );
      eq(
        (
          await tW('POST', `/stock/transfers/${big.id}/approve`, {
            items: [{ variant_id: vid(p1), qty: 100 }],
          })
        ).status,
        400,
        'sending less than asked needs a reason',
      );
      response = await tW('POST', `/stock/transfers/${big.id}/approve`, {
        items: [{ variant_id: vid(p1), qty: 100 }],
        note: 'Only 107 left, next delivery Monday',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(
        response.json.transfer.short_reason,
        'Only 107 left, next delivery Monday',
        'the reason is kept for the branch',
      );
      eq(
        (
          await tW('POST', `/stock/transfers/${big.id}/dispatch`, {
            items: [{ variant_id: vid(p1), qty: 90 }],
          })
        ).status,
        400,
        'sending less than approved needs a reason too',
      );
      eq((await tW('POST', `/stock/transfers/${big.id}/cancel`)).status, 200, 'cancelled');
      response = await tW('POST', `/stock/transfers/${tr.id}/approve`, {
        note: 'Only 20 left on the shelf',
        items: [
          { variant_id: vid(p1), qty: 20 },
          { variant_id: vid(p2), qty: 25 },
        ],
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.transfer.status, 'approved', 'approved');
      ok(
        response.json.transfer.events.some((event) => /less than asked/i.test(event.note || '')),
        'the event says the rest is closed',
      );
      eq(
        (await tW('POST', `/stock/transfers/${tr.id}/approve`, {})).status,
        409,
        'cannot approve twice',
      );
      eq(await stockOf(adm, 'warehouse', W1.id, p1), 107, 'nothing has left yet');
      response = await tW('POST', `/stock/transfers/${tr.id}/dispatch`);
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.transfer.status, 'dispatched', 'on the way');
      eq(await stockOf(adm, 'warehouse', W1.id, p1), 87, 'stock left the warehouse');
      eq(
        await stockOf(adm, 'warehouse', W1.id, p2),
        35,
        'FEFO: 20 from the old batch and 5 from the new one',
      );
      const bs = await batches('warehouse', W1.id, p2);
      eq(bs.length, 1, 'the old batch is empty');
      eq(bs[0].qty, 35, 'the new batch is left');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 4, 'not at the branch yet');
      eq(
        (await tW('POST', `/stock/transfers/${tr.id}/cancel`)).status,
        409,
        'cannot cancel once it is on the way',
      );
      eq(
        (await tB('POST', `/stock/transfers/${tr.id}/receive`, {})).status,
        404,
        'B cannot receive it',
      );
      eq(
        (
          await tA('POST', `/stock/transfers/${tr.id}/receive`, {
            items: [{ variant_id: vid(p1), qty: 21 }],
          })
        ).status,
        400,
        'cannot receive more than was sent',
      );
      response = await tA('POST', `/stock/transfers/${tr.id}/receive`, {
        items: [
          { variant_id: vid(p1), qty: 19 },
          { variant_id: vid(p2), qty: 25 },
        ],
        note: 'One box was wet',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.transfer.status, 'received', 'received');
      eq(response.json.transfer.units_sent, 45, 'sent');
      eq(response.json.transfer.units_received, 44, 'received less');
      ok(
        response.json.transfer.events.some((event) => /1 unit short/.test(event.note || '')),
        'the shortage is recorded',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p1), 23, 'branch stock');
      eq(await stockOf(tA, 'branch', branchA.id, p2), 25, 'branch expiry stock');
      const ab = await batches('branch', branchA.id, p2);
      eq(ab.length, 2, 'two batches arrived (old and new)');
      eq(ab[0].batch_no, 'B-OLD', 'first expiry first');
      eq(ab[0].qty, 20, 'quantity');
      eq(ab[0].expiry_date, day(10), 'the expiry date travelled with the stock');
      eq(
        (await tA('POST', `/stock/transfers/${tr.id}/receive`, {})).status,
        409,
        'cannot receive twice',
      );
      eq(
        (await api.call('GET', `/products/${p1.slug}`, null, { auth: false })).json.product
          .variants[0].stock,
        23,
        'shop total follows the branch',
      );
      const mv = (await tA('GET', `/stock/movements?variant_id=${vid(p1)}`)).json.items.map(
        (item) => item.kind,
      );
      ok(mv.includes('transfer_in') && mv.includes('receive'), `history: ${mv}`);
    },
  );

  await step(page, 'rejecting, cancelling and a warehouse sending stock on its own', async () => {
    const ask = async (qty = 3, callback = tA, to = branchA) =>
      (
        await callback('POST', '/stock/transfers', {
          from_type: 'warehouse',
          from_id: W1.id,
          to_type: 'branch',
          to_id: to.id,
          items: [{ variant_id: vid(p1), qty }],
        })
      ).json.transfer;
    let currentAsk = await ask();
    let response = await tW('POST', `/stock/transfers/${currentAsk.id}/reject`, {});
    eq(response.status, 400, 'a reason is needed');
    response = await tW('POST', `/stock/transfers/${currentAsk.id}/reject`, {
      note: 'Out of stock this week',
    });
    eq(response.status, 200, JSON.stringify(response.json));
    eq(response.json.transfer.status, 'rejected', 'rejected');
    currentAsk = await ask();
    eq(
      (await tB('POST', `/stock/transfers/${currentAsk.id}/cancel`)).status,
      404,
      'another branch cannot cancel it',
    );
    response = await tA('POST', `/stock/transfers/${currentAsk.id}/cancel`);
    eq(response.status, 200, 'the asker cancels');
    eq(response.json.transfer.status, 'cancelled', 'cancelled');
    response = await tW('POST', '/stock/transfers', {
      from_type: 'warehouse',
      from_id: W1.id,
      to_type: 'branch',
      to_id: branchB.id,
      items: [{ variant_id: vid(p1), qty: 10 }],
    });
    eq(response.status, 201, JSON.stringify(response.json));
    eq(response.json.transfer.status, 'approved', 'pushed by the sender: already approved');
    response = await tW('POST', `/stock/transfers/${response.json.transfer.id}/dispatch`);
    eq(response.status, 200, JSON.stringify(response.json));
    response = await tB('POST', `/stock/transfers/${response.json.transfer.id}/receive`, {});
    eq(response.status, 200, JSON.stringify(response.json));
    eq(await stockOf(tB, 'branch', branchB.id, p1), 10, 'B received all 10');
    eq(await stockOf(adm, 'warehouse', W1.id, p1), 77, 'central after the push');
    response = await tW('POST', '/stock/transfers', {
      from_type: 'warehouse',
      from_id: W1.id,
      to_type: 'warehouse',
      to_id: W2.id,
      items: [{ variant_id: vid(p1), qty: 30 }],
    });
    eq(response.status, 201, 'warehouse to warehouse');
    for (const item of ['dispatch'])
      response = await tW('POST', `/stock/transfers/${response.json.transfer.id}/${item}`);
    eq(response.status, 200, JSON.stringify(response.json));
    eq(
      (await adm('POST', `/stock/transfers/${response.json.transfer.id}/receive`, {})).status,
      200,
      'the owner can receive for any place',
    );
    eq(await stockOf(adm, 'warehouse', W2.id, p1), 30, 'second warehouse');
    eq((await tW('GET', '/stock/transfers?status=open')).json.items.length, 0, 'nothing open');
    eq(
      (
        await adm('POST', '/stock/transfers', {
          from_type: 'warehouse',
          from_id: W1.id,
          to_type: 'warehouse',
          to_id: W1.id,
          items: [{ variant_id: vid(p1), qty: 1 }],
        })
      ).status,
      400,
      'same place',
    );
    response = await tW('POST', '/stock/transfers', {
      from_type: 'warehouse',
      from_id: W1.id,
      to_type: 'branch',
      to_id: branchB.id,
      items: [{ variant_id: vid(p1), qty: 500 }],
    });
    response = await tW('POST', `/stock/transfers/${response.json.transfer.id}/dispatch`);
    eq(response.status, 409, 'cannot send more than the warehouse holds');
    ok(/not enough/i.test(response.json.error), response.json.error);
  });

  await step(
    page,
    'selling expiry products: the batch that expires first goes first, and comes back on cancel',
    async () => {
      const get = async () => await batches('branch', branchA.id, p2);
      let currentPlaceRaw = await placeRaw([{ variantId: vid(p2), qty: 20 }], branchA.id);
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      const o1 = currentPlaceRaw.json.order;
      currentPlaceRaw = await placeRaw([{ variantId: vid(p2), qty: 3 }], branchA.id);
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      const o2 = currentPlaceRaw.json.order;
      let bs = await get();
      eq(
        bs.find((item) => item.batch_no === 'B-OLD'),
        undefined,
        'old batch used up first',
      );
      eq(bs.find((item) => item.batch_no === 'B-NEW').qty, 2, 'then the next one');
      eq(await stockOf(tA, 'branch', branchA.id, p2), 2, 'stock is the sum of batches');
      eq((await placeRaw([{ variantId: vid(p2), qty: 3 }], branchA.id)).status, 400, 'only 2 left');
      eq(
        (await adm('PATCH', `/admin/orders/${o1.id}/status`, { status: 'cancelled' })).status,
        200,
        'cancel',
      );
      bs = await get();
      eq(bs.find((item) => item.batch_no === 'B-OLD').qty, 20, 'went back into the old batch');
      eq(bs.find((item) => item.batch_no === 'B-NEW').qty, 2, 'the new one is untouched');
      eq(await stockOf(tA, 'branch', branchA.id, p2), 22, 'stock back');
      eq(
        (await adm('PATCH', `/admin/orders/${o1.id}/status`, { status: 'pending' })).status,
        200,
        'reopen takes them again',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p2), 2, 'taken again');
      await adm('PATCH', `/admin/orders/${o1.id}/status`, { status: 'cancelled' });
      await adm('PATCH', `/admin/orders/${o2.id}/status`, { status: 'cancelled' });
      bs = await get();
      eq(bs.find((item) => item.batch_no === 'B-NEW').qty, 5, 'everything is back');
      eq(await stockOf(tA, 'branch', branchA.id, p2), 25, 'all 25');
      const mv = (await tA('GET', `/stock/movements?variant_id=${vid(p2)}&kind=sale`)).json.items;
      ok(mv.length >= 3, 'sales are in the history');
    },
  );

  await step(page, 'expired stock goes to quarantine by itself and cannot be sold', async () => {
    sql(
      `UPDATE stock_batches SET expiry_date = '${day(-1)}' WHERE batch_no = 'B-OLD' AND loc_type = 'branch' AND loc_id = '${branchA.id}';`,
    );
    let response = await tA('GET', '/stock/expiry');
    eq(response.status, 200, JSON.stringify(response.json));
    eq(response.json.expired.length, 1, 'one expired batch');
    eq(response.json.expired[0].batch_no, 'B-OLD', 'the right one');
    eq(response.json.expired[0].qty, 20, 'its quantity');
    eq(await stockOf(tA, 'branch', branchA.id, p2), 5, 'sellable stock no longer includes it');
    eq(
      response.json.soon.some((item) => item.batch_no === 'B-OLD'),
      false,
      'not in "soon"',
    );
    response = await placeRaw([{ variantId: vid(p2), qty: 6 }], branchA.id);
    eq(response.status, 400, 'only 5 are still in date');
    const mv = (await tA('GET', `/stock/movements?variant_id=${vid(p2)}&kind=expired`)).json.items;
    eq(mv.length, 1, 'ledger row for the sweep');
    eq(mv[0].delta, -20, 'delta');
    response = await tA('GET', '/stock/expiry');
    eq(response.json.expired.length, 1, 'running the sweep again changes nothing');
    eq(await stockOf(tA, 'branch', branchA.id, p2), 5, 'still 5');
    eq((await tB('GET', '/stock/expiry')).json.expired.length, 0, 'B sees only its own');
    response = await adm('GET', `/stock/expiry?loc_type=branch&loc_id=${branchA.id}`);
    eq(response.json.expired.length, 1, 'the owner sees any place');
  });

  await step(
    page,
    "write-offs: need the owner's approval, record who bears the loss, small ones approve themselves",
    async () => {
      const query = (await batches('branch', branchA.id, p2)).find(
        (item) => item.status === 'quarantine',
      );
      ok(query, 'a quarantined batch');
      const wo = (callback, body) =>
        callback('POST', '/stock/adjustments', {
          variant_id: vid(p2),
          batch_id: query.id,
          qty: 20,
          reason: 'expired',
          bearer: 'supplier',
          ...body,
        });
      eq((await wo(tA, { reason: 'because' })).status, 400, 'reason must be one of the list');
      eq((await wo(tA, { qty: 0 })).status, 400, 'quantity');
      eq((await wo(tA, { qty: 21 })).status, 400, 'more than the batch has');
      eq((await wo(tA, { batch_id: undefined })).status, 400, 'an expiry product needs its batch');
      eq((await wo(tA, { reason: 'other' })).status, 400, '"other" needs a note');
      eq((await wo(tA, { photo_url: 'javascript:alert(1)' })).status, 400, 'photo link is checked');
      let response = await wo(tA, {
        note: 'Found behind the shelf',
        photo_url: '/uploads/proof.jpg',
      });
      eq(response.status, 201, JSON.stringify(response.json));
      const { adjustment } = response.json;
      eq(adjustment.status, 'pending', 'waits for the owner');
      eq(adjustment.bearer, 'supplier', 'bearer');
      eq(adjustment.value, 20 * 150, 'valued at the batch cost');
      ok(/^WO-/.test(adjustment.number), 'number');
      eq(
        (await batches('branch', branchA.id, p2)).find((item) => item.id === query.id).qty,
        20,
        'nothing has changed yet',
      );
      eq(
        (await tA('POST', `/stock/adjustments/${adjustment.id}/approve`)).status,
        403,
        'a manager cannot approve their own',
      );
      eq(
        (await tW('POST', `/stock/adjustments/${adjustment.id}/approve`)).status,
        403,
        'nor a warehouse user',
      );
      eq(
        (await adm('POST', `/stock/adjustments/${adjustment.id}/reject`, {})).status,
        400,
        'rejecting needs a reason',
      );
      eq(
        (await adm('GET', '/stock/adjustments?status=pending')).json.pending >= 1,
        true,
        'the owner sees the pending count',
      );
      response = await adm('POST', `/stock/adjustments/${adjustment.id}/approve`);
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.adjustment.status, 'approved', 'approved');
      eq(response.json.adjustment.decided_name != null, true, 'who decided');
      eq(
        (await batches('branch', branchA.id, p2)).find((item) => item.id === query.id),
        undefined,
        'the quarantined batch is gone',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p2), 5, 'shelf stock was not touched');
      eq(
        (await adm('POST', `/stock/adjustments/${adjustment.id}/approve`)).status,
        400,
        'cannot decide twice',
      );
      // damaged plain stock: rejected, then approved; the owner's own are approved at once
      response = await tA('POST', '/stock/adjustments', {
        variant_id: vid(p1),
        qty: 3,
        reason: 'damaged',
        bearer: 'store',
      });
      eq(response.status, 201, JSON.stringify(response.json));
      const currentAdjustment = response.json.adjustment;
      response = await adm('POST', `/stock/adjustments/${currentAdjustment.id}/reject`, {
        note: 'Please recount first',
      });
      eq(response.status, 200, 'rejected');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 23, 'rejecting changes nothing');
      eq(
        (
          await adm('POST', '/stock/adjustments', {
            loc_type: 'branch',
            loc_id: branchA.id,
            variant_id: vid(p1),
            qty: 1,
            reason: 'lost',
          })
        ).json.adjustment.status,
        'approved',
        "the owner's own write-off is approved at once",
      );
      eq(await stockOf(tA, 'branch', branchA.id, p1), 22, 'one unit gone');
      eq(
        (await tA('POST', '/stock/adjustments', { variant_id: vid(p1), qty: 500, reason: 'lost' }))
          .status,
        400,
        'more than in stock',
      );
      eq(
        (await tA('PUT', '/stock/settings', { writeoff_limit: 99999 })).status,
        403,
        'only the owner sets the limit',
      );
      eq((await adm('PUT', '/stock/settings', { writeoff_limit: -1 })).status, 400, 'bad limit');
      eq(
        (await adm('PUT', '/stock/settings', { writeoff_limit: 1000, warn_days: 45 })).json.settings
          .warn_days,
        45,
        'saved',
      );
      response = await tA('POST', '/stock/adjustments', {
        variant_id: vid(p1),
        qty: 2,
        reason: 'damaged',
      });
      eq(
        response.json.adjustment.status,
        'approved',
        '2 x 300 is under the limit: approved by itself',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p1), 20, 'taken out at once');
      response = await tA('POST', '/stock/adjustments', {
        variant_id: vid(p1),
        qty: 5,
        reason: 'damaged',
      });
      eq(response.json.adjustment.status, 'pending', '5 x 300 is over the limit');
      eq((await tB('GET', '/stock/adjustments')).json.items.length, 0, "B sees none of A's");
      await adm('PUT', '/stock/settings', { writeoff_limit: 0, warn_days: 60 });
    },
  );

  await step(
    page,
    'stock counts post a signed correction; expiry products are counted per batch',
    async () => {
      const cnt = (callback, items, extra = {}) =>
        callback('POST', '/stock/counts', { items, ...extra });
      const decide = (id, action, body = {}) =>
        adm('POST', `/stock/adjustments/${id}/${action}`, body);
      const counts = async (callback, status) =>
        (await callback('GET', `/stock/adjustments?kind=count&status=${status}`)).json.items;
      eq((await cnt(tA, [])).status, 400, 'nothing counted');
      eq((await cnt(tA, [{ variant_id: vid(p1), counted: -1 }])).status, 400, 'negative');
      eq(
        (await cnt(tA, [{ variant_id: vid(p2), counted: 3 }])).status,
        400,
        'batches are counted one by one',
      );
      const nb = (await batches('branch', branchA.id, p2)).find(
        (item) => item.batch_no === 'B-NEW',
      );
      // the limit is 0: staff finding fewer must wait for the owner, and nothing changes meanwhile
      let currentCnt = await cnt(
        tA,
        [
          { variant_id: vid(p1), counted: 17 },
          { variant_id: vid(p2), batch_id: nb.id, counted: 4 },
        ],
        { note: 'Monthly count' },
      );
      eq(currentCnt.status, 200, JSON.stringify(currentCnt.json));
      eq(currentCnt.json.corrected, 0, 'nothing is corrected by itself');
      eq(currentCnt.json.waiting, 2, 'both shortfalls wait for the owner');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 20, 'the stock is unchanged until approved');
      const waiting = await counts(tA, 'pending');
      eq(waiting.length, 2, 'both are listed as waiting');
      const waitingP1 = waiting.find((item) => item.variant_id === vid(p1));
      eq(waitingP1.qty, -3, 'signed difference');
      eq(
        (await cnt(tA, [{ variant_id: vid(p1), counted: 15 }])).status,
        400,
        'cannot count the same item again while a count waits',
      );
      eq((await decide(waitingP1.id, 'approve')).status, 200, 'owner approves');
      const waitingBatch = waiting.find((item) => item.variant_id === vid(p2));
      eq(
        (await tA('POST', `/stock/adjustments/${waitingBatch.id}/approve`)).status,
        403,
        'staff cannot decide',
      );
      eq((await decide(waitingBatch.id, 'approve')).status, 200, 'owner approves the batch too');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'plain item corrected after approval');
      eq(await stockOf(tA, 'branch', branchA.id, p2), 4, 'batch corrected, stock follows');
      const mv = (await tA('GET', `/stock/movements?variant_id=${vid(p1)}&kind=count`)).json.items;
      eq(mv[0].delta, -3, 'ledger');
      eq((await counts(tA, 'approved')).length, 2, 'both are final');
      // a rejected count changes nothing
      await cnt(tA, [{ variant_id: vid(p1), counted: 10 }]);
      const refused = (await counts(tA, 'pending'))[0];
      eq((await decide(refused.id, 'reject', { note: 'Count again' })).status, 200, 'rejected');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'a rejected count changes nothing');
      // finding more is saved at once
      currentCnt = await cnt(tA, [{ variant_id: vid(p1), counted: 19 }]);
      eq(currentCnt.json.corrected, 1, 'more than expected is accepted at once');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 19, 'raised at once');
      // a small shortfall is saved at once; a big one waits (300 each)
      await adm('PUT', '/stock/settings', { writeoff_limit: 1000, warn_days: 60 });
      currentCnt = await cnt(tA, [{ variant_id: vid(p1), counted: 17 }]);
      eq(currentCnt.json.corrected, 1, '2 x 300 is under the limit');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'small shortfall taken out at once');
      currentCnt = await cnt(tA, [{ variant_id: vid(p1), counted: 12 }]);
      eq(currentCnt.json.waiting, 1, '5 x 300 is over the limit');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'big shortfall waits');
      await decide((await counts(tA, 'pending'))[0].id, 'reject', { note: 'No' });
      currentCnt = await cnt(tA, [{ variant_id: vid(p1), counted: 17 }]);
      eq(currentCnt.json.corrected + currentCnt.json.waiting, 0, 'no difference, no entry');
      // the owner counts without waiting, even for a big shortfall
      const here = { loc_type: 'branch', loc_id: branchA.id };
      currentCnt = await cnt(adm, [{ variant_id: vid(p1), counted: 2 }], here);
      eq(currentCnt.json.corrected, 1, 'the owner is never held');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 2, 'owner count applies at once');
      await cnt(adm, [{ variant_id: vid(p1), counted: 17 }], here);
      await adm('PUT', '/stock/settings', { writeoff_limit: 500000, warn_days: 60 });
      eq(
        (await cnt(tB, [{ variant_id: vid(p1), counted: 1 }])).json.waiting,
        0,
        'B counts its own',
      );
      await adm('PUT', '/stock/settings', { writeoff_limit: 0, warn_days: 60 });
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'A is untouched');
      eq((await counts(tA, 'pending')).length, 0, 'nothing is left waiting');
    },
  );

  await step(
    page,
    'the shop total stays right; moving an order to another branch moves its stock and its batches',
    async () => {
      const tot = async (product) =>
        (await api.call('GET', `/products/${product.slug}`, null, { auth: false })).json.product
          .variants[0].stock;
      const sumBranches = async (item) =>
        (await levels(adm, 'branch', branchA.id, `Stock ${RUN}`)).find(
          (entry) => entry.variant_id === vid(item),
        ).stock +
        (await levels(adm, 'branch', branchB.id, `Stock ${RUN}`)).find(
          (entry) => entry.variant_id === vid(item),
        ).stock;
      eq(await tot(p1), await sumBranches(p1), 'plain: total = branches');
      eq(await tot(p2), await sumBranches(p2), 'expiry: total = branches');
      // B needs some of the expiry item too
      let response = await tW('POST', '/stock/transfers', {
        from_type: 'warehouse',
        from_id: W1.id,
        to_type: 'branch',
        to_id: branchB.id,
        items: [{ variant_id: vid(p2), qty: 6 }],
      });
      response = await tW('POST', `/stock/transfers/${response.json.transfer.id}/dispatch`);
      response = await tB('POST', `/stock/transfers/${response.json.transfer.id}/receive`, {});
      eq(response.status, 200, JSON.stringify(response.json));
      eq(await stockOf(tB, 'branch', branchB.id, p2), 6, 'B has the expiry item');
      response = await placeRaw(
        [
          { variantId: vid(p1), qty: 1 },
          { variantId: vid(p2), qty: 3 },
        ],
        branchA.id,
      );
      eq(response.status, 201, JSON.stringify(response.json));
      const { order } = response.json;
      eq(await stockOf(tA, 'branch', branchA.id, p2), 1, 'A sold three');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 16, 'A sold one');
      response = await adm('PATCH', `/admin/orders/${order.id}/branch`, { branchId: branchB.id });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(await stockOf(tA, 'branch', branchA.id, p2), 4, 'A got them back');
      eq(await stockOf(tB, 'branch', branchB.id, p2), 3, 'B gave three');
      eq(await stockOf(tA, 'branch', branchA.id, p1), 17, 'plain back at A');
      eq(await stockOf(tB, 'branch', branchB.id, p1), 0, 'plain taken from B');
      eq(
        (await batches('branch', branchB.id, p2)).reduce((total, item) => total + item.qty, 0),
        3,
        "B's batches add up to its stock",
      );
      eq(await tot(p1), await sumBranches(p1), 'still consistent after the move');
      eq(await tot(p2), await sumBranches(p2), 'and for the expiry item');
      const hist = (await adm('GET', `/stock/movements?variant_id=${vid(p1)}&limit=100`)).json;
      ok(hist.total >= 8, `history has ${hist.total} rows`);
    },
  );

  await step(
    page,
    'the Excel import fills warehouses, their logins, opening stock, expiry flags and minimum levels',
    async () => {
      const name = `Imp exp ${RUN}`;
      const sheets = {
        Warehouses: [{ name: `Central ${RUN}`, city: 'Karachi' }],
        WarehouseStaff: [
          {
            name: 'Imp Store',
            email: `imp.store.${RUN}@example.com`,
            password: 'Passw0rd!x',
            warehouse: `North ${RUN}`,
          },
          {
            name: 'Lost',
            email: `lost.${RUN}@example.com`,
            password: 'Passw0rd!x',
            warehouse: 'Nowhere',
          },
        ],
        Products: [
          {
            name,
            category: cat.name,
            price: 500,
            cost_price: 200,
            has_expiry: 'yes',
            [`stock:Central ${RUN}`]: 12,
            [`stock:Stock A ${RUN}`]: 3,
          },
        ],
        StockLevels: [
          { location: `Stock A ${RUN}`, product: name, min: 5, target: 20 },
          { location: 'Nowhere', product: name, min: 1, target: 2 },
        ],
      };
      let currentAdm = await adm('POST', '/admin/import?dry=1', { mode: 'add', sheets });
      ok(
        currentAdm.status === 200 || currentAdm.status === 400,
        `dry run answers: ${currentAdm.status}`,
      );
      const text = JSON.stringify(currentAdm.json);
      ok(/Nowhere/.test(text), `the unknown place is reported: ${text.slice(0, 300)}`);
      sheets.WarehouseStaff.pop();
      sheets.StockLevels.pop();
      currentAdm = await adm('POST', '/admin/import', { mode: 'add', sheets });
      eq(currentAdm.status, 200, JSON.stringify(currentAdm.json).slice(0, 500));
      const prod = (await adm('GET', `/admin/products?q=${encodeURIComponent(name)}`)).json
        .items[0];
      ok(prod, 'product imported');
      const full = (await adm('GET', `/admin/products/${prod.id}`)).json.product;
      const value = full.variants[0].id;
      eq(
        (await adm('GET', `/admin/products/${prod.id}/expiry`)).json.has_expiry,
        true,
        'has_expiry read from the sheet',
      );
      eq(
        (await adm('GET', '/admin/warehouses')).json.items.find((item) => item.id === W1.id).city,
        'Karachi',
        'warehouse updated by name',
      );
      const at = async (type, id) =>
        (
          await adm(
            'GET',
            `/stock/stock?loc_type=${type}&loc_id=${id}&q=${encodeURIComponent(name)}`,
          )
        ).json.items.find((item) => item.variant_id === value);
      eq((await at('warehouse', W1.id)).stock, 12, 'warehouse opening stock');
      eq((await at('branch', branchA.id)).stock, 3, 'branch opening stock');
      eq((await at('branch', branchA.id)).min_qty, 5, 'level from StockLevels');
      eq((await at('branch', branchA.id)).target_qty, 20, 'target');
      eq(
        (await at('warehouse', W1.id)).batches.reduce((total, batch) => total + batch.qty, 0),
        12,
        'expiry item: batches add up to the stock',
      );
      const mv = (await adm('GET', `/stock/movements?variant_id=${value}&limit=20`)).json.items;
      ok(
        mv.length >= 2 && mv.every((item) => item.kind === 'opening'),
        `opening rows in the history: ${mv.map((item) => item.kind)}`,
      );
      const lg = await login(`imp.store.${RUN}@example.com`);
      eq(lg.user.role, 'warehouse', 'imported warehouse login works');
      eq(
        (await as(lg.token)('GET', '/stock/me')).json.loc.id,
        W2.id,
        'it belongs to the named warehouse',
      );
      eq(
        (await api.call('GET', `/products/${prod.slug}`, null, { auth: false })).json.product
          .variants[0].stock,
        3,
        'the shop total is the branches only',
      );
    },
  );

  await step(
    page,
    'screens: the owner opens Warehouses and Stock and sees the new menu entries',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/warehouses');
      await page
        .getByTestId('wh-name')
        .waitFor({ state: 'detached' })
        .catch(() => {});
      await page.getByText(`Central ${RUN}`).first().waitFor();
      ok(
        await page.getByText('Central', { exact: true }).first().isVisible(),
        'the central badge shows',
      );
      await page.getByText(`North ${RUN}`).first().click();
      await page.getByTestId('wh-name').waitFor();
      await fill(page, 'City', 'Rawalpindi');
      await page.getByTestId('wh-save').click();
      await toastSeen(page, 'Warehouse saved');
      await page.getByText('Rawalpindi').first().waitFor();
      await page.screenshot({ path: `${REPORT}/stock-warehouses.png` });
      await page.getByText(`North ${RUN}`).first().click();
      await page.getByRole('button', { name: 'Staff' }).click();
      await page.getByRole('heading', { name: 'Add a login' }).waitFor();
      await page.keyboard.press('Escape');
      await go(page, '/admin/stock');
      await page.getByTestId('stk-workspace').waitFor();
      // minimum and top-up numbers typed on the screen are really saved (the screen once sent names the server did not read)
      await page.getByTestId('stk-levels-edit').click();
      await page.getByTestId('stk-min').first().fill('7');
      await page.getByTestId('stk-target').first().fill('13');
      await page.getByTestId('stk-levels-save').click();
      await toastSeen(page, 'Minimums saved');
      await page.getByText('13', { exact: true }).first().waitFor({ timeout: 8000 });
      await page.reload();
      await page.getByTestId('stk-workspace').waitFor();
      await page.getByText('13', { exact: true }).first().waitFor({ timeout: 8000 });
      for (const item of [
        'Stock',
        'Transfers',
        'Expiry',
        'Write-offs & counts',
        'Deliveries',
        'History',
        'Reports',
        'Settings',
      ])
        await page
          .getByRole('button', { name: new RegExp(`^${item}`) })
          .first()
          .waitFor();
    },
  );

  await step(page, "screens: receive a delivery from the owner's Stock page", async () => {
    await pickSelect(page, 'Place', `Central ${RUN}`);
    await page.getByTestId('stk-rows').waitFor();
    const before = await stockOf(adm, 'warehouse', W1.id, p1);
    await page.getByTestId('stk-receive-open').click();
    await page.getByTestId('stk-receive').waitFor();
    await page.getByTestId('stk-pick-results').waitFor(); // the whole catalogue is listed before anything is typed
    ok(
      (await page.getByTestId('stk-pick-add').count()) > 3,
      'the full product list shows without searching',
    );
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${REPORT}/stock-receive-list.png` });
    await page.getByTestId('stk-pick-q').fill(`Stock ${RUN} plain`);
    await page.waitForTimeout(900);
    await page.getByTestId('stk-pick-add').first().click();
    await page.getByTestId('stk-pick-results').waitFor(); // the list stays open: more products can be added from the same search
    await page.getByText('Added', { exact: true }).first().waitFor();
    await page.getByTestId('stk-qty').fill('5');
    await page.getByTestId('stk-supplier').fill('Ui Supplier');
    await page.screenshot({ path: `${REPORT}/stock-receive.png` });
    await page.getByTestId('stk-receive-save').click();
    await toastSeen(page, 'Received 5 units');
    eq(await stockOf(adm, 'warehouse', W1.id, p1), before + 5, 'stock went up by 5');
    await page.getByRole('button', { name: /^Deliveries/ }).click();
    await page.getByText('Ui Supplier').first().waitFor();
    await page.getByRole('button', { name: /^History/ }).click();
    await page.getByText('Received').first().waitFor();
    await page.getByRole('button', { name: /^Stock$/ }).click();
    await page.getByTestId('stk-levels-edit').click();
    await page.getByTestId('stk-min').first().fill('12');
    await page.getByTestId('stk-target').first().fill('40');
    await page.getByTestId('stk-levels-save').click();
    await toastSeen(page, 'Minimums saved');
    await page.screenshot({ path: `${REPORT}/stock-central.png`, fullPage: true });
  });

  await step(
    page,
    'screens: a branch asks for stock from the suggestion, the warehouse approves less and sends, the branch receives short',
    async () => {
      await page.getByRole('button', { name: /^Transfers/ }).click();
      await pickSelect(page, 'Place', `Stock A ${RUN}`);
      await page.getByTestId('stk-suggest').waitFor();
      await page.screenshot({ path: `${REPORT}/stock-transfers-suggestion.png`, fullPage: true });
      await page.getByTestId('stk-suggest').click();
      await page.getByTestId('stk-transfer-form').waitFor();
      await page.getByTestId('stk-transfer-line').first().waitFor({ timeout: 8000 });
      ok(
        (await page.getByTestId('stk-transfer-line').count()) >= 1,
        'the suggestion filled the form',
      );
      await page.screenshot({ path: `${REPORT}/stock-transfer-form.png` });
      await page.getByTestId('stk-pick-results').waitFor();
      await page.getByText('available at the warehouse').first().waitFor({ timeout: 8000 });
      await page.getByTestId('stk-pick-results').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${REPORT}/stock-transfer-picker.png` });
      await page.getByTestId('stk-transfer-save').click();
      await toastSeen(page, 'requested');
      // warehouse staff sign in on their own screen
      const wp = await browser.newPage();
      await wp.setViewportSize({ width: 390, height: 844 });
      try {
        await go(wp, '/login');
        await wp.locator('input[type=email]').fill(`wali.${RUN}@example.com`);
        await wp.locator('input[type=password]').fill('Passw0rd!x');
        await wp.getByRole('button', { name: 'Log in' }).click();
        await wp.waitForURL(/\/warehouse/);
        await wp.getByTestId('stk-workspace').waitFor();
        await wp
          .getByRole('link', { name: /^Transfers/ })
          .first()
          .click();
        await wp.getByTestId('stk-transfers').waitFor();
        await wp
          .locator('tr, .dt-card, [role=row], li', { hasText: `Stock A ${RUN}` })
          .first()
          .click();
        await wp.getByTestId('stk-transfer-detail').waitFor();
        const qs = wp.getByTestId('stk-approve-qty');
        const count = await qs.count();
        ok(count >= 1, 'the asked quantities are prefilled');
        const last = qs.nth(count - 1);
        const asked = Number(await last.inputValue());
        ok(asked > 1, 'the asked quantity is prefilled');
        for (let index = 0; index < count - 1; index++) await qs.nth(index).fill('0'); // leave the other items out: the warehouse does not hold enough of them
        await last.fill(String(asked - 1));
        await wp.getByTestId('stk-short-note').fill('Only a few left until the next delivery');
        await wp.screenshot({ path: `${REPORT}/stock-warehouse-approve.png` });
        await wp.getByTestId('stk-approve').click();
        await toastSeen(wp, 'Approved');
        await wp.getByTestId('stk-dispatch').click();
        await toastSeen(wp, 'Sent');
        await wp.keyboard.press('Escape');
        await wp.screenshot({ path: `${REPORT}/stock-warehouse-home.png`, fullPage: true });
      } finally {
        await wp.close();
      }
      // back to the owner: receive on the branch's behalf, one short
      await page.reload();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.getByRole('button', { name: /^Transfers/ }).click();
      await pickSelect(page, 'Place', `Stock A ${RUN}`);
      await page.getByText('On the way').first().click();
      await page.getByTestId('stk-transfer-detail').waitFor();
      const rq = page.getByTestId('stk-recv-qty').first();
      const sent = Number(await rq.inputValue());
      await rq.fill(String(sent - 1));
      await page.getByText(/will be recorded as missing/).waitFor();
      await page.screenshot({ path: `${REPORT}/stock-receive-short.png` });
      await page.getByTestId('stk-receive-transfer').click();
      await toastSeen(page, 'Received');
      await page.getByText('1 unit short').first().waitFor();
      await page.screenshot({ path: `${REPORT}/stock-transfer-received.png` });
      await page.keyboard.press('Escape');
      await page.getByTestId('stk-transfer-detail').waitFor({ state: 'detached' });
      await page.getByTestId('stk-tf-received').click();
      await page.getByText('Received').first().waitFor();
    },
  );

  await step(
    page,
    'screens: write-offs wait for the owner, expiry shows the batches, reports and settings',
    async () => {
      const errs = [];
      const onErr = (error) => errs.push(error.message);
      page.on('pageerror', onErr);
      try {
        await page.getByRole('button', { name: /^Write-offs/ }).click();
        await page.getByTestId('stk-adj').first().waitFor();
        await page.screenshot({ path: `${REPORT}/stock-writeoffs.png`, fullPage: true });
        await page.getByTestId('stk-adj-reject-open').first().click();
        await page.getByTestId('stk-adj-details').waitFor();
        ok(
          (await page.getByTestId('stk-adj-details').innerText()).includes('Requested by'),
          'the write-off details open in a side panel',
        );
        await page.getByTestId('stk-adj-d-reject-open').click();
        await page.getByTestId('stk-adj-reject').waitFor();
        eq(await page.getByTestId('stk-adj-reject').isDisabled(), true, 'rejecting needs a reason');
        await page.getByTestId('stk-adj-note').fill('Please recount');
        await page.getByTestId('stk-adj-reject').click();
        await toastSeen(page, 'Rejected');
        await page.getByTestId('stk-wo-rejected').click();
        await page.getByTestId('stk-adj').first().waitFor();
        // a count that found fewer is decided in the same list
        const before = await stockOf(tA, 'branch', branchA.id, p1);
        await tA('POST', '/stock/counts', {
          items: [{ variant_id: vid(p1), counted: before - 1 }],
        });
        await page.getByTestId('stk-wo-pending').click();
        await page.getByTestId('stk-adj').filter({ hasText: 'Stock count' }).first().waitFor();
        await page.getByTestId('stk-adj').filter({ hasText: 'Stock count' }).first().click();
        await page.getByTestId('stk-adj-details').waitFor();
        ok(
          (await page.getByTestId('stk-adj-details').innerText()).includes('Counted difference'),
          'a count shows its difference',
        );
        await page.getByTestId('stk-adj-d-approve').click();
        await toastSeen(page, 'Approved');
        eq(await stockOf(tA, 'branch', branchA.id, p1), before - 1, 'approving applies the count');
        await adm('POST', '/stock/counts', {
          loc_type: 'branch',
          loc_id: branchA.id,
          items: [{ variant_id: vid(p1), counted: before }],
        });
        await page.getByRole('button', { name: /^Expiry/ }).click();
        await page.getByTestId('stk-expiry').waitFor();
        await page.screenshot({ path: `${REPORT}/stock-expiry.png`, fullPage: true });
        await page.getByRole('button', { name: /^Stock$/ }).click();
        await page.getByTestId('stk-count-open').click();
        await page.getByTestId('stk-count').waitFor();
        await page.screenshot({ path: `${REPORT}/stock-count.png` });
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /^Reports/ }).click();
        await page.getByTestId('stk-reports').waitFor();
        await page.getByText('At cost').first().waitFor();
        await page.screenshot({ path: `${REPORT}/stock-report-value.png`, fullPage: true });
        await page.getByRole('button', { name: 'Losses' }).click();
        await page.getByText('Written off').first().waitFor();
        await page.screenshot({ path: `${REPORT}/stock-report-losses.png`, fullPage: true });
        await page.getByRole('button', { name: 'Missing in transit' }).click();
        await page.getByText('Units missing').first().waitFor();
        await page.screenshot({ path: `${REPORT}/stock-report-missing.png`, fullPage: true });
        await page.getByRole('button', { name: /^Settings/ }).click();
        await page.getByTestId('stk-rules').waitFor();
        await page.getByTestId('stk-limit').fill('500');
        await page.getByTestId('stk-rules-save').click();
        await toastSeen(page, 'Saved');
        eq(
          (await adm('GET', '/stock/settings')).json.settings.writeoff_limit,
          500,
          'saved from the screen',
        );
        await adm('PUT', '/stock/settings', { writeoff_limit: 0, warn_days: 60 });
      } catch (error) {
        throw new Error(
          `${error.message.split('\n')[0]} | page errors: ${errs.join(' ; ').slice(0, 300)}`,
        );
      } finally {
        page.off('pageerror', onErr);
      }
    },
  );

  await step(
    page,
    'screens: a branch manager gets the same workspace on their own page',
    async () => {
      const bp = await browser.newPage();
      await bp.setViewportSize({ width: 390, height: 844 });
      try {
        await go(bp, '/login');
        await bp.locator('input[type=email]').fill(`mgra.${RUN}@example.com`);
        await bp.locator('input[type=password]').fill('Passw0rd!x');
        await bp.getByRole('button', { name: 'Log in' }).click();
        await bp.waitForURL(/\/branch/);
        await bp
          .getByRole('link', { name: /^Stock/ })
          .first()
          .click();
        await bp.getByTestId('stk-workspace').waitFor();
        eq(await bp.getByText('Place', { exact: true }).count(), 0, 'no place picker for staff');
        await bp.getByTestId('stk-rows').waitFor();
        await bp.screenshot({ path: `${REPORT}/stock-branch-mobile.png`, fullPage: true });
        // counting fewer than the system says waits for the owner, and the screen says so
        await bp.getByTestId('stk-count-open').click();
        await bp.getByTestId('stk-count-rule').waitFor();
        const boxes = bp.getByTestId('stk-counted');
        await boxes.first().waitFor();
        let target = null;
        for (let index = 0; index < (await boxes.count()) && !target; index += 1) {
          if (Number(await boxes.nth(index).getAttribute('placeholder')) > 0)
            target = boxes.nth(index);
        }
        ok(target, 'an item with stock to count');
        await target.fill('0');
        await bp.getByTestId('stk-count-save').click();
        await toastSeen(bp, 'waiting for the owner');
        const held = (await adm('GET', '/stock/adjustments?kind=count&status=pending')).json.items;
        eq(held.length, 1, 'the owner has one count to decide');
        eq(
          (await adm('POST', `/stock/adjustments/${held[0].id}/reject`, { note: 'Test' })).status,
          200,
          'cleared',
        );
      } finally {
        await bp.close();
      }
    },
  );

  await step(page, 'removal rules and switching the add-on off', async () => {
    let currentAdm = await adm('DELETE', `/admin/warehouses/${W1.id}`);
    eq(currentAdm.status, 409, 'holds stock');
    ok(/still holds/i.test(currentAdm.json.error), currentAdm.json.error);
    currentAdm = await adm('PUT', `/admin/warehouses/${W2.id}`, { is_central: true });
    eq(currentAdm.status, 200, JSON.stringify(currentAdm.json));
    eq(currentAdm.json.warehouse.is_central, true, 'central moved');
    eq(
      (await adm('GET', '/admin/warehouses')).json.items.filter((item) => item.is_central).length,
      1,
      'only one central',
    );
    currentAdm = await adm('PUT', `/admin/warehouses/${W2.id}`, { is_active: false });
    eq(currentAdm.status, 400, 'the central warehouse cannot be switched off');
    eq(
      (await adm('PUT', `/admin/warehouses/${W1.id}`, { name: `Main ${RUN}` })).json.warehouse.name,
      `Main ${RUN}`,
      'rename',
    );
    eq(
      (
        await adm('POST', `/admin/warehouses/${W1.id}/staff/${whs.id}/password`, {
          password: 'N3wPassw0rd!',
        })
      ).status,
      200,
      'password reset',
    );
    eq(
      (await adm('DELETE', `/admin/warehouses/${W1.id}/staff/${whs.id}`)).status,
      200,
      'staff removed',
    );
    eq(
      (await tW('GET', '/stock/me')).status === 401 ||
        (await tW('GET', '/stock/me')).status === 403,
      true,
      'their login stops working',
    );
    sql(`UPDATE store_warehouse SET enabled = 0;`);
    eq((await adm('GET', '/stock/me')).status, 404, 'switched off: the stock API stops');
    eq(
      (
        await adm('PUT', `/admin/branches/${branchA.id}/stock`, {
          items: [{ variantId: vid(p1), stock: 40 }],
        })
      ).status,
      200,
      'stock can be typed again',
    );
    const mv = (
      await adm(
        'GET',
        `/admin/branches/${branchA.id}/stock?q=${encodeURIComponent(`Stock ${RUN}`)}`,
      )
    ).json.items.find((item) => item.variant_id === vid(p1));
    eq(mv.stock, 40, 'typed value saved');
    sql(`UPDATE store_warehouse SET enabled = 1;`);
    const led = (await adm('GET', `/stock/movements?variant_id=${vid(p1)}&kind=count&limit=50`))
      .json.items;
    ok(
      led.some((item) => item.delta === 23 && /typed/i.test(item.note || '')),
      'typing stock still wrote a ledger row',
    );
    sql(`UPDATE store_warehouse SET enabled = 0;`);
  });

  await step(
    page,
    'a store with only branches can switch stock tracking on: deliveries, counts, write-offs, no transfers',
    async () => {
      const track = (callback) => callback('PUT', '/admin/branches/stock-tracking');
      eq((await tA('GET', '/stock/me')).status, 404, 'off until the owner switches it on');
      eq([401, 403].includes((await track(tA)).status), true, 'only the owner switches it on');
      await go(page, '/admin/branches');
      await page.getByTestId('branches-track-stock').click();
      await page.getByRole('button', { name: 'Turn on', exact: true }).click();
      await toastSeen(page, 'Stock tracking is on');
      await page.getByTestId('branches-track-stock').waitFor({ state: 'detached' });
      const me = (await tA('GET', '/stock/me')).json;
      eq(me.warehouses, false, 'no warehouses: nothing to request from');
      eq(
        (
          await adm('PUT', `/admin/branches/${branchA.id}/stock`, {
            items: [{ variantId: vid(p1), stock: 3 }],
          })
        ).status,
        409,
        'numbers can no longer be typed in',
      );
      const before = await stockOf(tA, 'branch', branchA.id, p1);
      eq(
        (
          await tA('POST', '/stock/receipts', {
            items: [{ variant_id: vid(p1), qty: 6 }],
            supplier: 'Local vendor',
          })
        ).status,
        201,
        'the branch receives from its supplier',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p1), before + 6, 'branch stock');
      const writeOff = await tA('POST', '/stock/adjustments', {
        variant_id: vid(p1),
        qty: 1,
        reason: 'damaged',
      });
      eq(writeOff.status, 201, 'a write-off is recorded');
      eq(writeOff.json.adjustment.status, 'pending', 'and waits for the owner');
      eq(
        (await adm('POST', `/stock/adjustments/${writeOff.json.adjustment.id}/approve`)).status,
        200,
        'approved',
      );
      eq(await stockOf(tA, 'branch', branchA.id, p1), before + 5, 'taken out after approval');
      eq(
        (await tA('GET', `/stock/movements?variant_id=${vid(p1)}`)).json.items.length >= 2,
        true,
        'the history has the receipt and the write-off',
      );
      eq((await adm('GET', '/admin/reports/expiry')).status, 200, 'the expiry report is available');
      // the screens: Stock is in the menu, and there are no Transfers
      await go(page, '/admin/stock');
      await page.getByTestId('stk-workspace').waitFor();
      eq(
        await page.getByRole('button', { name: /^Transfers/ }).count(),
        0,
        'no Transfers tab without warehouses',
      );
      await page.getByRole('button', { name: /^Deliveries/ }).waitFor();
      sql(`DELETE FROM settings WHERE key = 'stock_tracking';`);
      eq((await adm('GET', '/stock/me')).status, 404, 'cleaned up for the sections after this one');
    },
  );
});
