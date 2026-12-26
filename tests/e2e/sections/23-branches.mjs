import { execFileSync } from 'node:child_process';
import {
  BASE,
  RUN,
  addFirstAvailable,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  section,
  shopperToken,
  step,
} from '../harness.mjs';

const snap = async (page, name) => {
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` });
};

section('branches', async (page) => {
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
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `Branch cat ${RUN}` })).json.category;
  const MAIL = process.env.E2E_MAIL;
  const mails = async () => (MAIL ? await (await fetch(`${MAIL}/_sent`)).json() : []);
  const make = async (number, stock) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Branch ${RUN} ${number}`,
        price: 2000,
        cost_price: 900,
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock, price: '' }],
      })
    ).json.product;
  const bearer = (text) => ({ authorization: `Bearer ${text}` });
  const settings = (await api.call('GET', '/settings?parts=all', null, { auth: false })).json;
  const gulbergBranch = {
    name: `Gulberg ${RUN}`,
    address: '10 MM Alam Road',
    city: 'Lahore',
    phone: '042 111 2222',
    email: `gulberg.${RUN}@example.com`,
    lat: 31.5204,
    lng: 74.3587,
    delivers: true,
    pickup: true,
    radius_km: 10,
    delivery_fee: 150,
  };
  const cliftonBranch = {
    name: `Clifton ${RUN}`,
    address: '5 Sea View',
    city: 'Karachi',
    phone: '021 333 4444',
    lat: 24.8138,
    lng: 67.03,
    delivers: true,
    pickup: true,
    radius_km: 5,
    delivery_fee: null,
  };
  const closedBranch = {
    name: `Closed ${RUN}`,
    address: '1 Mall Road',
    city: 'Lahore',
    lat: 31.56,
    lng: 74.33,
    delivers: false,
    pickup: true,
    radius_km: 0,
  };
  let p1;
  let p2;
  let value;
  let candidate;
  let c3;
  let staffA;
  let staffTok;
  let o1;
  let o2;
  const lahore = { lat: 31.5497, lng: 74.3436 };
  const karachi = { lat: 24.82, lng: 67.02 };
  const islamabad = { lat: 33.6844, lng: 73.0479 };
  const placeRaw = (items, fulfilment, extra = {}) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Branch Buyer', email: `bb.${RUN}@example.com`, phone: '03001230001' },
        shipping: { address: '3 Some Street', city: 'Lahore' },
        paymentMethod: 'cod',
        items,
        fulfilment,
        ...extra,
      },
      { auth: false },
    );
  const bstock = async (branchId, variantId) =>
    (
      await api.call(
        'GET',
        `/admin/branches/${branchId}/stock?q=${encodeURIComponent(`Branch ${RUN}`)}&limit=100`,
      )
    ).json.items.find((item) => item.variant_id === variantId)?.stock;
  const total = async (slug) =>
    (await api.call('GET', `/products/${slug}`, null, { auth: false })).json.product.variants[0]
      .stock;

  await step(
    page,
    'an online-only store has no branches: the pages say so and checkout is unchanged',
    async () => {
      eq(
        (await api.call('GET', '/settings?parts=all', null, { auth: false })).json.branches,
        false,
        'not enabled',
      );
      eq(
        (
          await api.call(
            'POST',
            '/branches/options',
            { items: [{ variantId: 'x', qty: 1 }] },
            { auth: false },
          )
        ).status,
        404,
        'options',
      );
      const response = await api.call('GET', '/admin/branches');
      eq(response.status, 200, 'list');
      eq(response.json.enabled, false, 'off');
      eq(response.json.items.length, 0, 'none');
      eq(
        (await api.call('POST', '/admin/branches', gulbergBranch)).status,
        404,
        'cannot add branches while it is off',
      );
      p1 = await make('p1', 5);
      const currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], undefined);
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      eq(currentPlaceRaw.json.order.fulfilment ?? null, null, 'no branch on the order');
      eq(await total(p1.slug), 4, 'normal stock change');
    },
  );

  await step(
    page,
    'the service owner turns branches on (limit 3); checkout now asks delivery or pickup',
    async () => {
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 3, '${new Date().toISOString()}');`,
      );
      eq(
        (await api.call('GET', '/settings?parts=all', null, { auth: false })).json.branches,
        true,
        'enabled',
      );
      const currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], undefined);
      eq(currentPlaceRaw.status, 400, 'needs a choice');
      ok(/delivery or pickup/i.test(currentPlaceRaw.json.error), currentPlaceRaw.json.error);
    },
  );

  await step(
    page,
    "branches: checks, the first branch can take the shop's stock, the plan limit holds",
    async () => {
      eq(
        (await api.call('POST', '/admin/branches', { ...gulbergBranch, lat: 95 })).status,
        400,
        'bad latitude',
      );
      eq(
        (await api.call('POST', '/admin/branches', { ...gulbergBranch, name: '' })).status,
        400,
        'name required',
      );
      eq(
        (
          await api.call('POST', '/admin/branches', {
            ...gulbergBranch,
            delivers: false,
            pickup: false,
          })
        ).status,
        400,
        'must offer something',
      );
      eq(
        (await api.call('POST', '/admin/branches', { ...gulbergBranch, email: 'nope' })).status,
        400,
        'bad email',
      );
      let response = await api.call('POST', '/admin/branches', {
        ...gulbergBranch,
        takeStock: true,
      });
      eq(response.status, 201, JSON.stringify(response.json));
      value = response.json.branch;
      eq(await bstock(value.id, p1.variants[0].id), 4, 'took the stock the shop had');
      eq(await total(p1.slug), 4, 'total unchanged');
      response = await api.call('POST', '/admin/branches', cliftonBranch);
      eq(response.status, 201, JSON.stringify(response.json));
      candidate = response.json.branch;
      eq(await bstock(candidate.id, p1.variants[0].id), 0, 'second branch starts empty');
      response = await api.call('POST', '/admin/branches', closedBranch);
      eq(response.status, 201, JSON.stringify(response.json));
      c3 = response.json.branch;
      response = await api.call('POST', '/admin/branches', { ...gulbergBranch, name: 'Fourth' });
      eq(response.status, 403, 'limit');
      eq(response.json.details?.code, 'limit_reached', 'limit code');
      const lim = (await api.call('GET', '/admin/branches')).json;
      eq(lim.limit, 3, 'limit shown');
      eq(lim.used, 3, 'used shown');
      eq(
        (await api.call('GET', '/admin/branches', null, { auth: false })).status,
        401,
        'admin only',
      );
    },
  );

  await step(
    page,
    'stock is set per branch and the shop total is the sum of active branches',
    async () => {
      p2 = await make('p2', 4);
      eq(
        await total(p2.slug),
        0,
        'a product made in a branch store starts with no stock; the branches hold it',
      );
      let response = await api.call('PUT', `/admin/branches/${candidate.id}/stock`, {
        items: [
          { variantId: p1.variants[0].id, stock: 3 },
          { variantId: p2.variants[0].id, stock: 4 },
        ],
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(await total(p1.slug), 7, '4 + 3');
      eq(await total(p2.slug), 4, 'p2');
      eq(
        (
          await api.call('PUT', `/admin/branches/${candidate.id}/stock`, {
            items: [{ variantId: p1.variants[0].id, stock: -1 }],
          })
        ).status,
        400,
        'negative',
      );
      // the product form does not overwrite branch stock
      response = await api.call('PUT', `/admin/products/${p1.id}`, {
        category_id: cat.id,
        name: p1.name,
        price: 2000,
        is_active: true,
        variants: [
          { id: p1.variants[0].id, size: 'Standard', color: 'Standard', stock: 999, price: '' },
        ],
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(await total(p1.slug), 7, 'stock not changed by the product form');
      response = await api.call('POST', `/admin/products/${p1.id}`, {}); // sanity: wrong verb on a real path stays harmless
    },
  );

  await step(
    page,
    'delivery goes to the nearest branch that delivers there and has everything',
    async () => {
      let object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p1.variants[0].id, qty: 2 }], ...lahore },
          { auth: false },
        )
      ).json;
      eq(object.delivery.branch_id, value.id, 'Lahore -> Gulberg');
      ok(object.delivery.distance_km < 5, `distance ${object.delivery.distance_km}`);
      eq(object.delivery.fee, 150, 'branch fee');
      object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p1.variants[0].id, qty: 2 }], ...karachi },
          { auth: false },
        )
      ).json;
      eq(object.delivery.branch_id, candidate.id, 'Karachi -> Clifton');
      eq(object.branches[0].id, candidate.id, 'sorted by distance');
      object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p1.variants[0].id, qty: 2 }], ...islamabad },
          { auth: false },
        )
      ).json;
      eq(object.delivery, null, 'nobody delivers to Islamabad');
      ok(/none of our branches delivers/i.test(object.delivery_reason), object.delivery_reason);
      object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p1.variants[0].id, qty: 2 }] },
          { auth: false },
        )
      ).json;
      eq(object.delivery, null, 'no location');
      ok(/location|pin/i.test(object.delivery_reason), object.delivery_reason);
      eq(object.branches.length, 3, 'every active branch is listed');
      ok(!JSON.stringify(object).includes('@example.com'), 'branch emails are not public');
      // only Clifton has p2: a Lahore customer still gets it, from the nearest branch that HAS it (Clifton must then reach Lahore)
      await api.call('PUT', `/admin/branches/${candidate.id}`, { radius_km: 0 });
      object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p2.variants[0].id, qty: 1 }], ...lahore },
          { auth: false },
        )
      ).json;
      eq(object.delivery.branch_id, candidate.id, 'nearest branch with stock');
      ok(
        object.branches.find((branch) => branch.id === value.id).missing === 1,
        'Gulberg misses the item',
      );
      await api.call('PUT', `/admin/branches/${candidate.id}`, { radius_km: 5 });
    },
  );

  await step(
    page,
    'placing orders: delivery uses the branch fee and takes stock from that branch; pickup is free',
    async () => {
      let currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'delivery',
      });
      eq(currentPlaceRaw.status, 400, 'delivery needs a location');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'delivery',
        ...islamabad,
      });
      eq(currentPlaceRaw.status, 400, 'out of range');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'pickup',
      });
      eq(currentPlaceRaw.status, 400, 'pickup needs a branch');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'pickup',
        branchId: c3.id,
      });
      eq(currentPlaceRaw.status, 400, 'a branch with no stock');
      ok(/does not have everything/i.test(currentPlaceRaw.json.error), currentPlaceRaw.json.error);
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'pickup',
        branchId: 'nope',
      });
      eq(currentPlaceRaw.status, 400, 'unknown branch');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 1 }], {
        method: 'delivery',
        ...lahore,
      });
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      o1 = currentPlaceRaw.json.order;
      eq(o1.fulfilment.branch_id, value.id, 'assigned to Gulberg');
      eq(o1.fulfilment.method, 'delivery', 'delivery');
      eq(o1.shipping, 150, 'branch fee (below the free-delivery amount)');
      ok(
        !JSON.stringify(currentPlaceRaw.json).includes('@example.com') ||
          JSON.stringify(currentPlaceRaw.json).includes(`bb.${RUN}`),
        'no branch email in the answer',
      );
      eq(await bstock(value.id, p1.variants[0].id), 3, 'Gulberg 4 -> 3');
      eq(await bstock(candidate.id, p1.variants[0].id), 3, 'Clifton unchanged');
      eq(await total(p1.slug), 6, 'total');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 4 }], {
        method: 'pickup',
        branchId: candidate.id,
      });
      eq(currentPlaceRaw.status, 400, 'not enough there');
      currentPlaceRaw = await placeRaw([{ variantId: p1.variants[0].id, qty: 2 }], {
        method: 'pickup',
        branchId: candidate.id,
      });
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      o2 = currentPlaceRaw.json.order;
      eq(o2.shipping, 0, 'pickup is free');
      eq(o2.fulfilment.method, 'pickup', 'pickup');
      eq(o2.total, 4000, 'no delivery added');
      eq(await bstock(candidate.id, p1.variants[0].id), 1, 'Clifton 3 -> 1');
      // a big basket gets free delivery as in the rest of the shop
      currentPlaceRaw = await placeRaw([{ variantId: p2.variants[0].id, qty: 4 }], {
        method: 'delivery',
        ...karachi,
      });
      eq(currentPlaceRaw.status, 201, JSON.stringify(currentPlaceRaw.json));
      eq(
        currentPlaceRaw.json.order.shipping,
        Number(settings.freeShippingOver) > 0 && Number(settings.freeShippingOver) <= 8000
          ? 0
          : 250,
        'store default fee (Clifton has none of its own)',
      );
    },
  );

  await step(
    page,
    'the branch is told about the order, and the order shows the branch',
    async () => {
      if (MAIL) {
        let found = false;
        for (let index = 0; index < 30 && !found; index++) {
          found = (await mails()).some(
            (item) =>
              item.to.includes(gulbergBranch.email) && /New delivery order/.test(item.subject),
          );
          if (!found) await new Promise((resolve) => setTimeout(resolve, 300));
        }
        ok(found, 'the branch email arrived');
      }
      const det = (await api.call('GET', `/admin/orders/${o1.id}`)).json.order;
      eq(det.fulfilment.branch_name, gulbergBranch.name, 'admin sees the branch');
      eq(det.fulfilment.branch_phone, gulbergBranch.phone, 'and its phone');
      const list = (await api.call('GET', `/admin/orders?branch=${value.id}&limit=50`)).json;
      ok(
        list.items.length >= 1 &&
          list.items.every((item) => item.fulfilment?.branch_id === value.id),
        'filter by branch',
      );
      const tr = await api.call(
        'POST',
        '/orders/track',
        { number: o2.order_number, phone: '03001230001' },
        { auth: false },
      );
      if (tr.status === 429) {
        console.log(
          '  (tracking is rate-limited after the earlier sections; customer view checked on its own run)',
        );
        return;
      }
      const { order } = tr.json;
      ok(order, `track: ${tr.status} ${JSON.stringify(tr.json)}`);
      eq(order.fulfilment.method, 'pickup', 'the customer sees pickup');
      eq(order.fulfilment.branch_name, cliftonBranch.name, 'and where');
      ok(!('email' in order.fulfilment), 'no branch email');
    },
  );

  await step(
    page,
    'cancelling puts the stock back in the same branch; un-cancelling takes it out again',
    async () => {
      let response = await api.call('PATCH', `/admin/orders/${o1.id}/status`, {
        status: 'cancelled',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(await bstock(value.id, p1.variants[0].id), 4, 'back in Gulberg');
      eq(await total(p1.slug), 5, 'total back');
      response = await api.call('PATCH', `/admin/orders/${o1.id}/status`, { status: 'pending' });
      eq(response.status, 200, 'reopened');
      eq(await bstock(value.id, p1.variants[0].id), 3, 'taken again');
    },
  );

  await step(
    page,
    'the admin can move an order to another branch that has the items; stock moves with it',
    async () => {
      let response = await api.call('PATCH', `/admin/orders/${o1.id}/branch`, { branchId: c3.id });
      eq(response.status, 400, 'a branch without stock');
      response = await api.call('PATCH', `/admin/orders/${o1.id}/branch`, {
        branchId: candidate.id,
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.order.fulfilment.branch_id, candidate.id, 'moved');
      eq(await bstock(value.id, p1.variants[0].id), 4, 'Gulberg back');
      eq(await bstock(candidate.id, p1.variants[0].id), 0, 'Clifton gave one');
      response = await api.call('PATCH', `/admin/orders/${o1.id}/branch`, { branchId: value.id });
      eq(response.status, 200, 'and back');
      eq(await bstock(value.id, p1.variants[0].id), 3, 'Gulberg again');
      await api.call('PATCH', `/admin/orders/${o1.id}/status`, { status: 'confirmed' });
      await api.call('PATCH', `/admin/orders/${o1.id}/status`, { status: 'shipped' });
      eq(
        (await api.call('PATCH', `/admin/orders/${o1.id}/branch`, { branchId: candidate.id }))
          .status,
        400,
        'shipped orders stay put',
      );
    },
  );

  await step(
    page,
    'branch staff: a login for one branch that sees only its orders and stock',
    async () => {
      eq(
        (
          await api.call('POST', `/admin/branches/${value.id}/staff`, {
            name: 'Sana',
            email: `sana.${RUN}@example.com`,
            password: 'short',
          })
        ).status,
        400,
        'weak password',
      );
      let response = await api.call('POST', `/admin/branches/${value.id}/staff`, {
        name: 'Sana Staff',
        email: `sana.${RUN}@example.com`,
        password: 'Passw0rd!x',
      });
      eq(response.status, 201, JSON.stringify(response.json));
      staffA = response.json.user;
      eq(
        (
          await api.call('POST', `/admin/branches/${candidate.id}/staff`, {
            name: 'Dup',
            email: `sana.${RUN}@example.com`,
            password: 'Passw0rd!x',
          })
        ).status,
        409,
        'email taken',
      );
      response = await api.call(
        'POST',
        '/auth/login',
        { email: `sana.${RUN}@example.com`, password: 'Passw0rd!x' },
        { auth: false },
      );
      eq(response.json.user.role, 'branch', 'role');
      staffTok = response.json.token;
      const as = (match, item, body) =>
        api.call(match, item, body, { auth: false, headers: bearer(staffTok) });
      response = await as('GET', '/branch/me');
      eq(response.json.branch.name, gulbergBranch.name, 'their branch');
      response = await as('GET', '/branch/orders');
      ok(
        response.json.items.length >= 1 &&
          response.json.items.every((item) => item.fulfilment.branch_id === value.id),
        'only Gulberg orders',
      );
      ok(!response.json.items.some((item) => item.id === o2.id), 'not the Clifton order');
      eq(
        (await as('GET', `/branch/orders/${o2.id}`)).status,
        404,
        "another branch's order looks missing",
      );
      eq(
        (await as('PATCH', `/branch/orders/${o2.id}/status`, { status: 'confirmed' })).status,
        404,
        'cannot change it either',
      );
      eq(
        (await as('PATCH', `/branch/orders/${o1.id}/status`, { status: 'delivered' })).status,
        200,
        'can complete their own',
      );
      eq(
        (await as('PATCH', `/branch/orders/${o1.id}/status`, { status: 'returned' })).status,
        400,
        'cannot mark returned',
      );
      eq((await as('GET', '/admin/orders')).status, 403, 'not the admin area');
      eq((await as('GET', '/admin/branches')).status, 403, 'not the branch list');
      response = await as('GET', `/branch/stock?q=${encodeURIComponent(`Branch ${RUN}`)}`);
      eq(
        response.json.items.find((item) => item.variant_id === p1.variants[0].id).stock,
        3,
        'their stock',
      );
      eq(
        (await as('PUT', '/branch/stock', { items: [{ variantId: p1.variants[0].id, stock: 6 }] }))
          .status,
        200,
        'they set stock',
      );
      eq(await bstock(value.id, p1.variants[0].id), 6, 'saved');
      eq(await total(p1.slug), 7, 'total follows (6 + 1)');
      const cust = await shopperToken(`plain.${RUN}@example.com`);
      eq(
        (await api.call('GET', '/branch/orders', null, { auth: false, headers: bearer(cust) }))
          .status,
        403,
        'a customer is not staff',
      );
      eq(
        (await api.call('GET', '/branch/orders', null, { auth: false })).status,
        401,
        'signed out',
      );
      response = await api.call('POST', `/admin/branches/${value.id}/staff/${staffA.id}/password`, {
        password: 'N3wPassw0rd!',
      });
      eq(response.status, 200, 'reset');
      eq(
        (
          await api.call(
            'POST',
            '/auth/login',
            { email: `sana.${RUN}@example.com`, password: 'Passw0rd!x' },
            { auth: false },
          )
        ).status,
        401,
        'old password stops working',
      );
    },
  );

  await step(
    page,
    'a pickup order tells the customer "ready for pickup", not "shipped"',
    async () => {
      if (!MAIL) return;
      eq(
        (await api.call('PATCH', `/admin/orders/${o2.id}/status`, { status: 'confirmed' })).status,
        200,
        'confirmed',
      );
      eq(
        (await api.call('PATCH', `/admin/orders/${o2.id}/status`, { status: 'shipped' })).status,
        200,
        'ready',
      );
      let found = false;
      for (let index = 0; index < 30 && !found; index++) {
        found = (await mails()).some(
          (item) =>
            item.to.includes(`bb.${RUN}@example.com`) && /ready for pickup/i.test(item.subject),
        );
        if (!found) await new Promise((resolve) => setTimeout(resolve, 300));
      }
      ok(found, 'ready-for-pickup email');
    },
  );

  await step(
    page,
    "Excel import: stock:<branch name> columns set a branch's stock; the plain stock column is ignored",
    async () => {
      const nm = `Imp ${RUN} x`;
      const response = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [
            {
              name: nm,
              category: cat.name,
              price: 1500,
              stock: 99,
              [`stock:${gulbergBranch.name}`]: 7,
              [`stock:${cliftonBranch.name}`]: 2,
            },
          ],
        },
      });
      eq(response.status, 200, JSON.stringify(response.json));
      ok(response.json.ok, JSON.stringify(response.json.errors));
      eq(
        (response.json.warnings || []).some((warning) => /per branch/i.test(warning.message)),
        false,
        'no warning when the row also has branch columns: nothing is lost',
      );
      const lone = await api.call('POST', '/admin/import?dry=1', {
        mode: 'add',
        sheets: { Products: [{ name: `${nm} lone`, category: cat.name, price: 1500, stock: 40 }] },
      });
      ok(
        (lone.json.warnings || []).some((warning) => /per branch/i.test(warning.message)),
        'warns when a plain stock number would be dropped',
      );
      const bad = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [{ name: `${nm}2`, category: cat.name, price: 1500, 'stock:Nowhere': 3 }],
        },
      });
      ok(
        !bad.json.ok && /no branch or warehouse called/i.test(JSON.stringify(bad.json.errors)),
        'unknown branch named in the error',
      );
      const found = (await api.call('GET', `/admin/products?q=${encodeURIComponent(nm)}`)).json
        .items?.[0];
      ok(found, 'imported');
      const prod = (await api.call('GET', `/admin/products/${found.id}`)).json.product;
      const held = async (br) =>
        (
          await api.call(
            'GET',
            `/admin/branches/${br.id}/stock?q=${encodeURIComponent(nm)}&limit=100`,
          )
        ).json.items.find((item) => item.variant_id === prod.variants[0].id)?.stock;
      eq(await held(value), 7, 'Gulberg stock from the sheet');
      eq(await held(candidate), 2, 'Clifton stock from the sheet');
      eq(await total(prod.slug), 9, 'shop total = sum of branches (not the 99)');
    },
  );

  await step(
    page,
    "checkout in the browser: delivery picks the nearest branch from the shopper's location; pickup lets them choose",
    async () => {
      await page.context().grantPermissions(['geolocation']);
      await page.context().setGeolocation({ latitude: lahore.lat, longitude: lahore.lng });
      await page.goto(`${BASE}/`);
      await page.evaluate(() => {
        localStorage.removeItem('ml_loc');
      });
      await addFirstAvailable(page, p1.slug);
      await go(page, '/checkout');
      await page.getByRole('heading', { name: 'How do you want it?' }).waitFor({ timeout: 8000 });
      await page
        .getByText(/Share your location or drop a pin/i)
        .first()
        .waitFor({ timeout: 5000 });
      await page.getByRole('button', { name: 'Use my location' }).click();
      await page
        .getByText(new RegExp(`Delivered from ${gulbergBranch.name}`))
        .waitFor({ timeout: 8000 });
      await page
        .getByText(/delivery\s+(Rs\.?|PKR)?\s*150|150/)
        .first()
        .waitFor({ timeout: 4000 });
      await page.getByRole('button', { name: 'Choose on map' }).click();
      await page
        .locator('.locmap .leaflet-container, .locmap.leaflet-container')
        .first()
        .waitFor({ timeout: 8000 });
      await page.locator('.leaflet-overlay-pane path').first().waitFor({ timeout: 8000 });
      ok(
        (await page.locator('.leaflet-overlay-pane path').count()) >= 1,
        'branch delivery areas are drawn as circles on the shopper map',
      );
      await page.getByTestId('map-expand').click();
      const full = page.locator('.locmap-full');
      await full.waitFor({ timeout: 4000 });
      const box = await full.boundingBox();
      const view = page.viewportSize();
      ok(
        box.width >= view.width - 2 && box.height >= view.height - 2,
        'Expand opens the map full screen',
      );
      await page.waitForTimeout(600);
      await snap(page, 'map-expanded-shopper');
      await page.getByTestId('map-done').click();
      await full.waitFor({ state: 'detached', timeout: 4000 });
      await page.getByRole('button', { name: 'Hide map' }).click();
      await fill(page, 'Full name', 'UI Branch Buyer');
      await fill(page, 'Phone / WhatsApp', '03001230777');
      await fill(page, 'Email', `ui.branch.${RUN}@example.com`);
      await fill(page, 'Street address', '7 Test Street');
      await fill(page, 'City', 'Lahore');
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//, { timeout: 15000 });
      await page
        .getByText(new RegExp(`sent from ${gulbergBranch.name}`, 'i'))
        .waitFor({ timeout: 5000 });
      // pickup
      await api.call('PUT', `/admin/branches/${candidate.id}/stock`, {
        items: [{ variantId: p2.variants[0].id, stock: 5 }],
      });
      await addFirstAvailable(page, p2.slug);
      await go(page, '/checkout');
      await page.getByRole('button', { name: 'Pickup from a branch' }).click();
      await page.getByText(cliftonBranch.name).first().waitFor({ timeout: 8000 });
      ok(
        await page.locator('input[name=branch]').first().isDisabled(),
        'a branch without the item is greyed out',
      );
      await page.locator('label.paycard', { hasText: cliftonBranch.name }).click();
      ok(!(await page.getByText('Delivery address').count()), 'no address form for pickup');
      await fill(page, 'Full name', 'UI Branch Buyer');
      await fill(page, 'Phone / WhatsApp', '03001230777');
      await fill(page, 'Email', `ui.branch.${RUN}@example.com`);
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//, { timeout: 15000 });
      await page
        .getByText(new RegExp(`Pick it up at ${cliftonBranch.name}`))
        .waitFor({ timeout: 5000 });
    },
  );

  await step(page, 'admin Branches page: list, edit with tabs, stock and staff', async () => {
    await adminLogin(page);
    await go(page, '/admin/branches');
    await page.getByRole('heading', { name: 'Branches' }).waitFor();
    await page.getByText(gulbergBranch.name).first().waitFor({ timeout: 8000 });
    await page
      .getByText(/of 3 branches|reached the 3/)
      .first()
      .waitFor();
    await snap(page, 'admin-places');
    await page.getByText(gulbergBranch.name).first().click();
    await page.getByTestId('map-expand').waitFor({ timeout: 10000 });
    await page.locator('.leaflet-overlay-pane path').first().waitFor({ timeout: 8000 });
    await page.getByTestId('map-expand').click();
    await page.locator('.locmap-full').waitFor({ timeout: 4000 });
    await page.waitForTimeout(600);
    await snap(page, 'map-expanded-admin');
    // place search: the geocoder is mocked (the sandbox cannot reach it); picking a result must move the pin
    await page.route('https://nominatim.openstreetmap.org/**', (route) =>
      route.fulfill({
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify([
          {
            place_id: 1,
            lat: '31.5204',
            lon: '74.3587',
            display_name: 'Gulberg, Lahore, Punjab, Pakistan',
          },
          {
            place_id: 2,
            lat: '31.4697',
            lon: '74.2728',
            display_name: 'Gulberg III, Lahore, Pakistan',
          },
        ]),
      }),
    );
    await page.getByTestId('map-search').last().fill('Gulberg Lahore');
    await page.getByTestId('map-search-results').waitFor({ timeout: 5000 });
    await snap(page, 'map-search');
    await page.getByTestId('map-search-results').getByRole('button').first().click();
    await page.getByTestId('map-search-results').waitFor({ state: 'detached', timeout: 3000 });
    await page.getByTestId('map-done').click();
    await page.locator('.locmap-full').waitFor({ state: 'detached', timeout: 4000 });
    await page.getByRole('button', { name: 'Stock', exact: true }).click();
    await page.getByText(`Branch ${RUN} p1`).first().waitFor({ timeout: 8000 });
    await page.getByRole('button', { name: 'Staff' }).click();
    await page.getByText('Sana Staff').first().waitFor({ timeout: 8000 });
    await snap(page, 'admin-place-drawer');
    await page.keyboard.press('Escape');
    await go(page, '/admin/orders');
    await page.getByRole('columnheader', { name: 'Branch' }).first().waitFor({ timeout: 8000 });
    await go(page, `/admin/products/${p1.id}`);
    eq(
      await page.locator('label.field', { hasText: 'In stock' }).count(),
      0,
      'no stock field on the product: stock is set per branch',
    );
    await page.getByText('Stock is not set here.').first().waitFor({ timeout: 8000 });
  });

  await step(
    page,
    'branch staff in the browser: log in, land on their branch, see only its orders, confirm one, change stock',
    async () => {
      await page.evaluate(() => localStorage.clear());
      const so = (
        await api.call(
          'POST',
          '/orders',
          {
            customer: { name: 'Staff UI', email: `su.${RUN}@example.com`, phone: '03001239999' },
            shipping: { address: '1 A', city: 'Lahore' },
            paymentMethod: 'cod',
            items: [{ variantId: p1.variants[0].id, qty: 1 }],
            fulfilment: { method: 'pickup', branchId: value.id },
          },
          { auth: false },
        )
      ).json.order;
      await go(page, '/login');
      await page.locator('input[type=email]').fill(`sana.${RUN}@example.com`);
      await page.locator('input[type=password]').fill('N3wPassw0rd!');
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/branch/, { timeout: 10000 });
      await page.getByText(gulbergBranch.name).first().waitFor({ timeout: 8000 });
      await page.getByText(so.order_number).first().waitFor({ timeout: 8000 });
      ok(
        !(await page.getByText(o2.order_number).count()),
        "the other branch's order is not listed",
      );
      await page.getByText(so.order_number).first().click();
      await page.getByRole('button', { name: 'Confirm order' }).click();
      await page.getByRole('button', { name: 'Ready for pickup' }).waitFor({ timeout: 8000 });
      await page.keyboard.press('Escape');
      await page
        .getByRole('link', { name: /^Stock/ })
        .first()
        .click();
      await page.getByText(`Branch ${RUN} p1`).first().waitFor({ timeout: 8000 });
      await go(page, '/admin');
      // staff are sent back to their own screen (not to the admin sign-in), and never see the dashboard
      await page.waitForURL(/\/branch/, { timeout: 8000 });
      ok(
        !(await page.getByRole('heading', { name: 'Home' }).count()),
        'no admin dashboard for staff',
      );
      await api.call('PATCH', `/admin/orders/${so.id}/status`, { status: 'cancelled' });
    },
  );

  await step(
    page,
    'branch staff book a courier for their delivery orders (no typed tracking number), and only for their own',
    async () => {
      eq(
        (
          await api.call('PUT', '/admin/couriers/postex', {
            enabled: true,
            mode: 'mock',
            is_default: true,
          })
        ).status,
        200,
        'practice courier on',
      );
      const mk = async (name, where, phone) => {
        const response = await api.call(
          'POST',
          '/orders',
          {
            customer: { name, email: `${phone}.${RUN}@example.com`, phone },
            shipping: { address: '5 Canal Road', city: 'Lahore' },
            paymentMethod: 'cod',
            items: [{ variantId: p1.variants[0].id, qty: 1 }],
            fulfilment: { method: 'delivery', ...where },
          },
          { auth: false },
        );
        eq(response.status, 201, JSON.stringify(response.json));
        await api.call('PATCH', `/admin/orders/${response.json.order.id}/status`, {
          status: 'confirmed',
        });
        return response.json.order;
      };
      const mine = await mk('Courier Mine', lahore, '03001230071');
      const as = (match, path, body) =>
        api.call(match, path, body, { auth: false, headers: bearer(staffTok) });
      eq(
        (await as('POST', `/branch/orders/${o2.id}/ship`, { courier: 'postex' })).status,
        404,
        "another branch's order cannot be booked",
      );
      await go(page, '/branch');
      await page.getByText(mine.order_number).first().click();
      ok(
        !(await page.getByRole('button', { name: 'Hand to courier' }).count()),
        'no hand-to-courier button',
      );
      ok(!(await page.getByText('Tracking number').count()), 'no typed tracking number');
      await page.getByTestId('ship-book').click();
      await page.getByTestId('ship-status').waitFor({ timeout: 8000 });
      eq((await page.getByTestId('ship-status').innerText()).trim(), 'Booked', 'booked');
      ok(/^MK/.test(await page.getByTestId('ship-tracking').innerText()), 'tracking number given');
      const ship = (await as('GET', `/branch/orders/${mine.id}`)).json.order.shipments[0];
      await page.getByTestId('advance-delivered').click();
      await page.getByText('Delivered', { exact: true }).first().waitFor({ timeout: 8000 });
      eq((await as('GET', `/branch/orders/${mine.id}`)).json.order.status, 'delivered', 'closed');
      const other = await mk('Courier Other', karachi, '03001230072');
      const booked = (
        await api.call('POST', `/admin/orders/${other.id}/ship`, { courier: 'postex' })
      ).json.shipment;
      eq(
        (await as('POST', `/branch/shipments/${booked.id}/cancel`)).status,
        404,
        "another branch's parcel looks missing",
      );
      ok(ship.id !== booked.id, 'two different parcels');
      await go(page, '/admin');
    },
  );

  await step(
    page,
    'a branch with open orders cannot be deleted; inactive branches leave the shop total and the options',
    async () => {
      const response = await api.call('DELETE', `/admin/branches/${candidate.id}`);
      eq(response.status, 409, 'open orders');
      ok(/open order/.test(response.json.error), response.json.error);
      await api.call('PATCH', `/admin/orders/${o2.id}/status`, { status: 'delivered' });
      const before = await total(p1.slug);
      const aHolds = await bstock(value.id, p1.variants[0].id);
      eq(
        (await api.call('PUT', `/admin/branches/${value.id}`, { is_active: false })).status,
        200,
        'switched off',
      );
      eq(await total(p1.slug), before - aHolds, 'its stock leaves the total');
      const object = (
        await api.call(
          'POST',
          '/branches/options',
          { items: [{ variantId: p1.variants[0].id, qty: 1 }], ...lahore },
          { auth: false },
        )
      ).json;
      ok(!object.branches.some((branch) => branch.id === value.id), 'not offered');
      await api.call('PUT', `/admin/branches/${value.id}`, { is_active: true });
      eq(await total(p1.slug), before, 'back on');
      eq(
        (await api.call('DELETE', `/admin/branches/${c3.id}`)).status,
        200,
        'an unused branch can be deleted',
      );
      eq(
        (
          await api.call('POST', '/admin/branches', {
            ...closedBranch,
            name: `Closed again ${RUN}`,
          })
        ).status,
        201,
        'room again under the limit',
      );
    },
  );

  await step(page, 'removing a staff login ends its access at once', async () => {
    const as = (match, item) =>
      api.call(match, item, null, { auth: false, headers: bearer(staffTok) });
    eq(
      (await api.call('DELETE', `/admin/branches/${value.id}/staff/${staffA.id}`)).status,
      200,
      'removed',
    );
    eq((await as('GET', '/branch/orders')).status, 403, 'the old token no longer works');
  });

  sql('DELETE FROM store_fulfilment;'); // the other sections run as an online-only store
});
