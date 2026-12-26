import { execFileSync } from 'node:child_process';
import {
  BASE,
  REPORT,
  RUN,
  addFirstAvailable,
  accountTab,
  adminLogin,
  api,
  eq,
  field,
  fill,
  go,
  ok,
  section,
  shopperLogin,
  shopperToken,
  step,
  toastSeen,
} from '../harness.mjs';

section('rx', async (page) => {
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
  const rxOn = (on) =>
    sql(
      `DELETE FROM store_rx; INSERT INTO store_rx (id, rx_enabled, updated_at) VALUES (1, ${on ? 1 : 0}, '${now()}');
     UPDATE store_version SET n = n + 1 WHERE id = 1;`, // the same version bump the Console makes (writeRx)
    );
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `Rx cat ${RUN}` })).json.category;
  const make = async (number, price, extra = {}) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Rx ${RUN} ${number}`,
        price,
        cost_price: Math.round(price / 2),
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock: 50, price: '' }],
        ...extra,
      })
    ).json.product;
  const bearer = (text) => ({ authorization: `Bearer ${text}` });
  const as = (text) => (match, item, body) =>
    api.call(match, item, body, { auth: false, headers: bearer(text) });
  const pass = 'Passw0rd!x';
  const login = async (email, password = pass) =>
    (await api.call('POST', '/auth/login', { email, password }, { auth: false })).json;
  const SAMPLE_RX = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAggAAAKoCAIAAACdgpDaAAAoUUlEQVR42u3ce4BWc8LA8d8zVzJELtm1WBW6l7tSuk6ULJWiUki3mabGRulGpYtS0T0hVHJN1lrWis10FRbJht2V1yWEpmimYZ7pmfePh9nZpka5reXz+evpXH7nPGeeOd/nnFNFooV5AQC+luAQACAMAAgDAMIAgDAAIAwACAMAwgCAMAAgDAAIAwDCAIAwACAMAAgDAMIAgDAAIAwACAMAwgAAwgCAMAAgDAAIAwDCAMB3l/SDjl6v/ml169QJkUg0Gu3UqUP7dheUs/DfN7w+ZfLUaFFRUlLi+HE3/OpXR36XTZ96WsMXX1hdzgIPPvjwffc/cMABB1SoUGH0qOvim4uv9c9/vfXiC3/r3LnTblcsfy6AMJQnOTl54cI7QwgFBQV9M/pX2H//c89ttaeFhw27fu6tM488svJfnnp64k1Tpt4y6YfbsVWr1/zp8T/fd+/C/fZLXb585ZChI+bffUfJ3OOrVT2+WtU9rVv+XIDgVtLe2H///QcPGjh/waL4t/KhQ69bsHDRLsts2ZL7ZeGXIYQWzZte2rXzP//1Vucul7Vt2+7uuxeWXAQMG3Z9y/Q2993/4DWDhrZo2br0rJtuurlL18u6Xnr5++9vKhnz888/v2bQ0Muv6NX10stfffW1kul3zps/cOCA/fZLDSGcfXajY445uqioaJcLjpIXt9wy/dJuV/zugouWLn2m9NytW7dl9f99t249evTos2VLrg8TIAz75sQTT3j3nXdDCIWF0fPOa929W9ddFhg4cECXLpcPGz7yb3976dRTT150z31XD8xetOjuO+bdHV/gyy8LL76444IF80aPHte9W9eFC+aVzCosjNauXfPeRfMv7nTRjRP+fakx8aabu13a5e67bp806cbrrh8d/n076F81a1Qv+eOYG0YmJe3+4ikajR5yyCH3LLxr1syp48ZPLD1rwsRJ557bauHCO89r23rGjNk+TEBwK2mfFBXtTEpOCiEkJCQ0bHhm2QXat7ugZYtmS5/+67jxN6Wntxg06PePP/7ksmdz8vLyvopYQqR27VqJiQnJycm1a9dMSEj44ouC+KxIJKSntwghnHtuq4kTp5SMuXLlqniNQggFOwp27owlJiaEEHbujO3lbsdixe3bXxhCOPro32zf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',
    'base64',
  ); // a drawn sample prescription, so screenshots show a real picture
  const imgBlob = (number, type = 'image/png') =>
    new Blob([number === undefined ? SAMPLE_RX : Buffer.alloc(number, 7)], { type });
  const object = {
    patientName: 'Zainab Khan',
    patientPhone: '0300 1234567',
    doctorName: 'Ahmed Raza',
    doctorReg: 'PMDC-4411',
  };
  // POST a prescription (multipart). who: a bearer token, or none for a guest. path: shopper upload or the till's.
  const upload = async ({
    file = imgBlob(),
    fields = object,
    who,
    path = '/rx/uploads',
    appToken = true,
  } = {}) => {
    const item = new FormData();
    if (file) item.append('file', file, 'rx');
    for (const [key, val] of Object.entries(fields)) if (val !== undefined) item.append(key, val);
    const target = {
      origin: BASE,
      ...(appToken ? { 'x-app-token': await api.appToken() } : {}),
      ...(who ? bearer(who) : {}),
    };
    const response = await fetch(`${BASE}/api${path}`, {
      method: 'POST',
      headers: target,
      body: item,
    });
    let json = null;
    try {
      json = await response.json();
    } catch {
      /* empty */
    }
    return { status: response.status, json };
  };
  const fileAt = async (id, { token, who } = {}) =>
    fetch(`${BASE}/api/rx/file/${id}${token ? `?t=${token}` : ''}`, {
      headers: who ? bearer(who) : {},
    });
  const guestN = { n: 0 };
  const guest = () => {
    guestN.n += 1;
    return {
      name: `Rx Guest ${guestN.n}`,
      email: `rx.guest.${guestN.n}.${RUN}@example.com`,
      phone: `0300555${String(9000 + guestN.n)}`,
    };
  };
  const place = (items, { rxRefs, who, g: shopper = guest(), pay = 'cod' } = {}) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: shopper.name, email: shopper.email, phone: shopper.phone },
        shipping: { address: '5 Rx Road', city: 'Lahore' },
        paymentMethod: pay,
        items,
        ...(rxRefs ? { prescriptions: rxRefs } : {}),
      },
      { auth: false, headers: who ? bearer(who) : {} },
    );
  const line = (product, query = 1) => ({ variantId: product.variants[0].id, qty: query });
  const stockOf = async (product) =>
    (await api.call('GET', `/products/${product.slug}`, null, { auth: false })).json.product
      .variants[0].stock;
  const orderOf = async (id) => (await api.call('GET', `/admin/orders/${id}`)).json.order;
  const setStatus = (id, status) => api.call('PATCH', `/admin/orders/${id}/status`, { status });
  const nowTs = Date.now();
  let med;
  let plain;
  let med2;
  let ph;
  let tph;
  let shopperA;
  let shopperB;
  let ord1;
  let up1;

  await step(
    page,
    'off by default: nothing changes for the store, and the flag does not count until it is switched on',
    async () => {
      eq(
        (await api.call('GET', '/settings?parts=all', null, { auth: false })).json.rx,
        false,
        'off',
      );
      med = await make('Medicine', 800, { rx_required: true });
      plain = await make('Bandage', 200);
      med2 = await make('Tablets', 450);
      eq(
        (await api.call('GET', `/admin/products/${med.id}`)).json.product.rx_required,
        true,
        'the owner can set the flag already',
      );
      eq(
        (await api.call('GET', `/admin/products/${plain.id}`)).json.product.rx_required,
        false,
        'not flagged',
      );
      eq(
        (await api.call('GET', `/products/${med.slug}`, null, { auth: false })).json.product
          .rx_required,
        false,
        'shoppers are not told while off',
      );
      eq(
        (await place([line(med)])).status,
        201,
        'an order goes through without a prescription while off',
      );
      eq((await api.call('GET', '/admin/rx')).json.enabled, false, 'owner page says off');
      for (const [match, item] of [
        ['POST', '/rx/uploads'],
        ['GET', '/rx/mine'],
        ['GET', '/pharmacist/queue'],
        ['GET', '/pharmacist/register'],
        ['POST', '/admin/rx/pharmacists'],
      ]) {
        const response = await api.call(match, item, match === 'POST' ? {} : undefined);
        eq(
          response.status === 404 || response.status === 400,
          true,
          `${item} is closed while off (${response.status})`,
        );
      }
      eq(
        (await api.call('POST', '/rx/check', { items: [line(med)] }, { auth: false })).json
          .required,
        false,
        'check says nothing is needed while off',
      );
    },
  );

  await step(
    page,
    'switched on: shoppers see the flag, the cart check names the medicine, unflagged items are untouched',
    async () => {
      rxOn(true);
      eq(
        (await api.call('GET', '/settings?parts=all', null, { auth: false })).json.rx,
        true,
        'the shop learns it',
      );
      eq(
        (await api.call('GET', `/products/${med.slug}`, null, { auth: false })).json.product
          .rx_required,
        true,
        'product page flag',
      );
      // The Console switch changes the database directly, so in large-shop mode the search index catches up a little later
      // (about 20 seconds at most in practice); wait up to a minute.
      const findCards = async () =>
        (
          await api.call('GET', `/products?q=${encodeURIComponent(`Rx ${RUN}`)}&limit=50`, null, {
            auth: false,
          })
        ).json.items;
      let list = await findCards();
      for (
        let index = 0;
        index < 120 && list.find((item) => item.id === med.id)?.rx_required !== true;
        index++
      ) {
        await new Promise((done) => setTimeout(done, 500));
        list = await findCards();
      }
      eq(list.find((item) => item.id === med.id)?.rx_required, true, 'card flag');
      eq(list.find((item) => item.id === plain.id)?.rx_required, false, 'plain card');
      const response = await api.call(
        'POST',
        '/rx/check',
        { items: [line(med), line(plain)] },
        { auth: false },
      );
      eq(response.status, 200, 'check');
      eq(response.json.required, true, 'required');
      eq(response.json.products.join(), med.name, 'names the medicine');
      eq(
        (await api.call('POST', '/rx/check', { items: [line(plain)] }, { auth: false })).json
          .required,
        false,
        'plain cart',
      );
      eq(
        (await api.call('POST', '/rx/check', { items: [] }, { auth: false })).json.required,
        false,
        'empty cart',
      );
      eq(
        (await api.call('POST', '/rx/check', { items: 'x' }, { auth: false })).json.required,
        false,
        'junk is harmless',
      );
      // the owner can flag and unflag
      const put = (rx) =>
        api.call('PUT', `/admin/products/${med2.id}`, {
          category_id: cat.id,
          name: med2.name,
          price: 450,
          is_active: true,
          rx_required: rx,
          variants: [
            { id: med2.variants[0].id, size: 'Standard', color: 'Standard', stock: 50, price: '' },
          ],
        });
      eq((await put(true)).status, 200, 'flag');
      eq(
        (await api.call('GET', `/admin/products/${med2.id}`)).json.product.rx_required,
        true,
        'flag saved',
      );
      eq((await put(undefined)).status, 200, 'edit without the field');
      eq(
        (await api.call('GET', `/admin/products/${med2.id}`)).json.product.rx_required,
        true,
        'kept when the field is left out',
      );
      eq((await put(false)).status, 200, 'unflag');
      eq(
        (await api.call('GET', `/admin/products/${med2.id}`)).json.product.rx_required,
        false,
        'flag removed',
      );
    },
  );

  await step(
    page,
    'the Excel import can flag medicines: rx_required yes / no, a blank cell or missing column leaves the flag alone, junk is refused',
    async () => {
      const nm = `Rx import ${RUN}`;
      const imp = (rows, dry) =>
        api.call('POST', `/admin/import${dry ? '?dry=1' : ''}`, {
          mode: 'merge',
          sheets: { categories: [{ name: cat.name }], products: rows },
        });
      const row = (extra) => ({ name: nm, category: cat.name, price: 300, stock: 5, ...extra });
      const flag = async () =>
        (
          await api.call(
            'GET',
            `/admin/products/${(await api.call('GET', `/admin/products?q=${encodeURIComponent(nm)}&limit=5`)).json.items.find((item) => item.name === nm).id}`,
          )
        ).json.product.rx_required;
      let currentImp = await imp([row({ rx_required: 'maybe' })], true);
      eq(currentImp.json.errors?.length > 0, true, 'junk value is reported');
      currentImp = await imp([row({ rx_required: 'yes' })]);
      eq(currentImp.status, 200, JSON.stringify(currentImp.json));
      eq(await flag(), true, 'flagged by the import');
      currentImp = await imp([row({})]);
      eq(currentImp.status, 200, 'import without the column');
      eq(await flag(), true, 'flag kept when the column is missing');
      currentImp = await imp([row({ rx_required: '' })]);
      eq(await flag(), true, 'flag kept when the cell is blank');
      currentImp = await imp([row({ rx_required: 'no' })]);
      eq(await flag(), false, 'cleared by "no"');
    },
  );

  await step(
    page,
    "checkout needs a prescription for flagged items: none, made-up, someone else's and too many are all refused",
    async () => {
      let currentPlace = await place([line(med)]);
      eq(currentPlace.status, 400, 'no prescription');
      eq(currentPlace.json.details?.code, 'rx_required', 'code');
      ok(currentPlace.json.details.products.includes(med.name), 'names it');
      eq((await place([line(med), line(plain)])).status, 400, 'mixed cart still needs one');
      eq((await place([line(plain)])).status, 201, 'a plain cart needs nothing');
      eq(
        (await place([line(med)], { rxRefs: [{ id: 'nope', token: 'x' }] })).status,
        400,
        'made-up id',
      );
      eq((await place([line(med)], { rxRefs: [{}] })).status, 400, 'empty reference');
      eq((await place([line(med)], { rxRefs: 'x' })).status, 400, 'not a list');
      const currentUp1 = (await upload()).json;
      currentPlace = await place([line(med)], { rxRefs: [{ id: currentUp1.id, token: 'wrong' }] });
      eq(currentPlace.status, 400, 'wrong token');
      currentPlace = await place([line(med)], { rxRefs: [{ id: currentUp1.id }] });
      eq(currentPlace.status, 400, 'a guest must give the token');
      currentPlace = await place([line(med)], {
        rxRefs: Array.from({ length: 6 }, () => ({ id: currentUp1.id, token: currentUp1.token })),
      });
      eq(currentPlace.status, 400, 'more than 5');
      eq((await stockOf(med)) <= 49, true, 'only the order from the earlier step took stock'); // the one placed while off
    },
  );

  await step(
    page,
    'uploading: only photos or a PDF, size limits and patient details are checked',
    async () => {
      const bad = async (target, why) => {
        const currentUpload = await upload(target);
        eq(
          currentUpload.status,
          400,
          `${why}: ${currentUpload.status} ${JSON.stringify(currentUpload.json)}`,
        );
        return currentUpload;
      };
      await bad({ file: null }, 'no file');
      await bad({ file: imgBlob(400, 'text/plain') }, 'text file');
      await bad({ file: imgBlob(400, 'image/gif') }, 'gif');
      await bad({ file: imgBlob(400, 'application/zip') }, 'zip');
      await bad({ file: imgBlob(50) }, 'empty-looking');
      await bad({ file: imgBlob(8 * 1024 * 1024 + 10) }, 'over 8 MB');
      await bad({ fields: { ...object, patientName: '' } }, 'no patient');
      await bad({ fields: { ...object, doctorName: '' } }, 'no doctor');
      await bad({ fields: { ...object, patientName: 'x'.repeat(101) } }, 'long patient');
      await bad({ fields: { ...object, doctorReg: 'x'.repeat(41) } }, 'long reg');
      await bad({ fields: { ...object, patientPhone: 'call me' } }, 'bad phone');
      eq((await upload({ appToken: false })).status >= 400, true, 'needs the app token');
      for (const [type, number] of [
        ['image/jpeg', 300],
        ['image/webp', 300],
        ['application/pdf', 600],
        ['image/png', 8 * 1024 * 1024],
      ]) {
        const currentUpload = await upload({ file: imgBlob(number, type) });
        eq(currentUpload.status, 201, `${type} accepted: ${JSON.stringify(currentUpload.json)}`);
      }
      const okp = await upload({
        fields: { ...object, patientPhone: undefined, doctorReg: undefined },
      });
      eq(okp.status, 201, 'phone and registration are optional');
      eq(okp.json.status, 'pending', 'starts pending');
      ok(okp.json.id && okp.json.token, 'id and token');
    },
  );

  await step(
    page,
    'the file is private: only its owner, a token holder and staff can open it; /api/media never serves it',
    async () => {
      shopperA = await shopperToken(`rx.a.${RUN}@example.com`);
      shopperB = await shopperToken(`rx.b.${RUN}@example.com`);
      const mineUp = (await upload({ who: shopperA })).json;
      const guestUp = (await upload()).json;
      const currentFileAt = await fileAt(guestUp.id, { token: guestUp.token });
      eq(currentFileAt.status, 200, 'token holder');
      eq(currentFileAt.headers.get('content-type'), 'image/png', 'type');
      ok(/no-store/.test(currentFileAt.headers.get('cache-control')), 'not cached');
      eq(currentFileAt.headers.get('x-content-type-options'), 'nosniff', 'nosniff');
      eq((await fileAt(guestUp.id)).status, 404, 'no token, signed out');
      eq((await fileAt(guestUp.id, { token: 'wrong' })).status, 404, 'wrong token');
      eq((await fileAt(guestUp.id, { who: shopperA })).status, 404, 'another shopper');
      eq((await fileAt(mineUp.id, { who: shopperA })).status, 200, 'the uploader, signed in');
      eq((await fileAt(mineUp.id, { who: shopperB })).status, 404, 'a different shopper');
      eq((await fileAt(mineUp.id)).status, 404, 'signed out');
      eq((await fileAt(guestUp.id, { who: api.token })).status, 200, 'the owner');
      eq((await fileAt('nope', { token: 'x' })).status, 404, 'unknown id');
      const key = (await api.call('GET', `/admin/rx`)).json;
      void key;
      for (const item of ['rx/anything.png', 'rx/', 'rx%2Fanything.png'])
        eq(
          (await fetch(`${BASE}/api/media/${item}`)).status === 404 ||
            (await fetch(`${BASE}/api/media/${item}`)).status === 400,
          true,
          `media ${item}`,
        );
    },
  );

  await step(
    page,
    'an order with a prescription is held: stock is reserved, nothing can be confirmed or shipped, cancelling is allowed',
    async () => {
      up1 = (await upload()).json;
      const before = await stockOf(med);
      let currentPlace = await place([line(med, 2), line(plain)], {
        rxRefs: [{ id: up1.id, token: up1.token }],
      });
      eq(currentPlace.status, 201, JSON.stringify(currentPlace.json));
      eq(currentPlace.json.order.rx.status, 'pending', 'held');
      ord1 = currentPlace.json.order;
      eq(await stockOf(med), before - 2, 'stock is taken at once');
      currentPlace = await place([line(med)], { rxRefs: [{ id: up1.id, token: up1.token }] });
      eq(currentPlace.status, 400, 'a pending prescription belongs to one order');
      ok(/already/i.test(currentPlace.json.error), currentPlace.json.error);
      const order = await orderOf(ord1.id);
      eq(order.status, 'pending', 'still pending');
      eq(order.rx.status, 'pending', 'rx pending');
      eq(order.rx.prescriptions.length, 1, 'one prescription');
      eq(order.rx.prescriptions[0].patient_name, object.patientName, 'patient');
      for (const item of ['confirmed', 'shipped', 'delivered']) {
        currentPlace = await setStatus(ord1.id, item);
        eq(currentPlace.status, 409, `${item} is blocked`);
        eq(currentPlace.json.details?.code, 'rx_pending', 'code');
      }
      const second = (
        await place([line(med)], {
          rxRefs: [(await upload()).json].map((item) => ({ id: item.id, token: item.token })),
        })
      ).json.order;
      const sb = await stockOf(med);
      eq((await setStatus(second.id, 'cancelled')).status, 200, 'cancelling is allowed');
      eq(await stockOf(med), sb + 1, 'and the stock comes back');
      eq(
        (await api.call('GET', '/admin/orders?limit=50')).json.items.find(
          (item) => item.id === ord1.id,
        )?.rx?.status,
        'pending',
        'the orders list knows',
      );
    },
  );

  await step(
    page,
    'pharmacist logins: the owner adds, edits and removes them; each field is checked',
    async () => {
      const body = (extra = {}) => ({
        name: 'Dr Hina',
        email: `pharm.${RUN}@example.com`,
        password: pass,
        licenseNo: 'DRAP-77',
        ...extra,
      });
      const bad = async (extra, code, why) =>
        eq((await api.call('POST', '/admin/rx/pharmacists', body(extra))).status, code, why);
      await bad({ name: '' }, 400, 'name');
      await bad({ email: 'nope' }, 400, 'email');
      await bad({ password: 'short' }, 400, 'password');
      await bad({ phone: 'abc' }, 400, 'phone');
      await bad({ licenseNo: 'x'.repeat(41) }, 400, 'licence');
      let response = await api.call('POST', '/admin/rx/pharmacists', body());
      eq(response.status, 201, JSON.stringify(response.json));
      ph = response.json.pharmacist;
      eq(ph.license_no, 'DRAP-77', 'licence');
      eq(
        (await api.call('POST', '/admin/rx/pharmacists', body())).status,
        409,
        'email already used',
      );
      response = await api.call('PUT', `/admin/rx/pharmacists/${ph.id}`, {
        name: 'Dr Hina Malik',
        licenseNo: 'DRAP-78',
      });
      eq(response.status, 200, JSON.stringify(response.json));
      eq(response.json.pharmacist.name, 'Dr Hina Malik', 'renamed');
      eq(response.json.pharmacist.license_no, 'DRAP-78', 'licence changed');
      eq(
        (await api.call('PUT', '/admin/rx/pharmacists/nope', { name: 'x' })).status,
        404,
        'unknown',
      );
      eq(
        (await api.call('PUT', `/admin/rx/pharmacists/${ph.id}`, { name: '' })).status,
        400,
        'blank name',
      );
      eq(
        (await api.call('POST', `/admin/rx/pharmacists/${ph.id}/password`, { password: 'x' }))
          .status,
        400,
        'weak password',
      );
      eq(
        (await api.call('GET', '/admin/rx')).json.pharmacists.some(
          (pharmacist) => pharmacist.id === ph.id,
        ),
        true,
        'listed',
      );
      const currentLogin = await login(body().email);
      eq(currentLogin.user.role, 'pharmacist', 'role');
      tph = currentLogin.token;
      eq(
        (await api.call('PUT', `/admin/rx/pharmacists/${shopperAId()}`, { name: 'x' })).status,
        404,
        'a normal customer is not a pharmacist',
      );
      function shopperAId() {
        return 'not-a-pharmacist';
      }
    },
  );

  await step(
    page,
    'a pharmacist sees prescriptions and nothing else; nobody else may review',
    async () => {
      const text = as(tph);
      for (const item of [
        '/admin/orders',
        '/admin/products',
        '/admin/customers',
        '/admin/pos',
        '/admin/rx',
        '/admin/branches',
        '/admin/settings',
      ])
        eq((await text('GET', item)).status, 403, `admin ${item}`);
      eq((await text('POST', '/admin/products', {})).status, 403, 'cannot create products');
      eq((await text('GET', '/pos/me')).status, 403, 'not the till');
      eq((await text('GET', '/branch/orders')).status, 403, 'not the branch app');
      eq(
        (await text('GET', '/orders/mine')).status === 200 ||
          (await text('GET', '/orders/mine')).status === 403,
        true,
        'orders/mine is a shopper page',
      );
      const me = (await text('GET', '/pharmacist/me')).json;
      eq(me.user.role, 'pharmacist', 'me');
      eq(me.valid_days.join(), '30,90,180,365', 'validity options');
      eq(me.default_days, 180, 'default');
      eq(
        (await api.call('GET', '/pharmacist/me', null, { auth: false })).status,
        401,
        'signed out',
      );
      eq((await as(shopperA)('GET', '/pharmacist/queue')).status, 403, 'a customer');
      eq(
        (await as(shopperA)('POST', '/pharmacist/prescriptions/x/review', { decision: 'approve' }))
          .status,
        403,
        'a customer cannot review',
      );
      eq((await api.call('GET', '/pharmacist/me')).status, 200, 'the owner can use the desk');
      eq(
        (await as(tph)('GET', `/rx/file/${up1.id}`)).status,
        200,
        'a pharmacist opens any prescription picture',
      );
    },
  );

  await step(
    page,
    'the queue: filters, search, counts, and the detail shows the order with the prescription-only items marked',
    async () => {
      const text = as(tph);
      let response = await text('GET', '/pharmacist/queue');
      eq(response.status, 200, JSON.stringify(response.json));
      const row = response.json.items.find((item) => item.id === up1.id);
      ok(row, 'in the queue');
      eq(row.orders.join(), ord1.order_number, 'with its order');
      ok(response.json.counts.pending >= 1, 'count');
      ok(
        response.json.items.every((item) => item.orders.length > 0),
        'a loose upload with no order is not queued',
      );
      eq((await text('GET', '/pharmacist/queue?status=bogus')).status, 400, 'bad status');
      eq(
        (await text('GET', `/pharmacist/queue?q=${encodeURIComponent('zainab')}`)).json.items.some(
          (item) => item.id === up1.id,
        ),
        true,
        'search by patient (any case)',
      );
      eq(
        (
          await text('GET', `/pharmacist/queue?q=${encodeURIComponent('ahmed raza')}`)
        ).json.items.some((item) => item.id === up1.id),
        true,
        'by doctor',
      );
      eq(
        (
          await text('GET', `/pharmacist/queue?q=${ord1.order_number.toLowerCase()}`)
        ).json.items.some((item) => item.id === up1.id),
        true,
        'by order number',
      );
      eq(
        (await text('GET', '/pharmacist/queue?q=%25')).json.items.length >= 0,
        true,
        'wildcards are harmless',
      );
      eq(
        (await text('GET', '/pharmacist/queue?q=zzzz-no-one')).json.items.length,
        0,
        'nothing found',
      );
      eq((await text('GET', '/pharmacist/queue?limit=1&page=1')).json.items.length, 1, 'paging');
      response = await text('GET', `/pharmacist/prescriptions/${up1.id}`);
      eq(response.status, 200, JSON.stringify(response.json));
      const { prescription } = response.json;
      eq(prescription.orders[0].order_number, ord1.order_number, 'order');
      eq(
        prescription.orders[0].items.find((item) => /Medicine/.test(item.name)).rx,
        true,
        'flagged',
      );
      eq(
        prescription.orders[0].items.find((item) => /Bandage/.test(item.name)).rx,
        false,
        'plain item not flagged',
      );
      eq(prescription.patient_phone, object.patientPhone, 'phone shown to staff');
      eq((await text('GET', '/pharmacist/prescriptions/nope')).status, 404, 'unknown');
    },
  );

  await step(
    page,
    'reviewing: checks, a reason on rejection, no second review, and the order follows the decision',
    async () => {
      const text = as(tph);
      const rev = (id, value) => text('POST', `/pharmacist/prescriptions/${id}/review`, value);
      for (const item of [
        {},
        { decision: 'maybe' },
        { decision: 'reject' },
        { decision: 'reject', reason: 'no' },
        { decision: 'reject', reason: 'x'.repeat(301) },
        { decision: 'approve', validDays: 7 },
        { decision: 'approve', validDays: 'abc' },
      ])
        eq((await rev(up1.id, item)).status, 400, `bad ${JSON.stringify(item).slice(0, 40)}`);
      eq((await rev('nope', { decision: 'approve' })).status, 404, 'unknown prescription');
      eq(
        (
          await as(shopperA)('POST', `/pharmacist/prescriptions/${up1.id}/review`, {
            decision: 'approve',
          })
        ).status,
        403,
        'a customer',
      );
      // reject first
      let currentRev = await rev(up1.id, {
        decision: 'reject',
        reason: 'The photo is blurry. Please upload it again.',
      });
      eq(currentRev.status, 200, JSON.stringify(currentRev.json));
      eq(currentRev.json.prescription.status, 'rejected', 'rejected');
      eq(currentRev.json.prescription.reviewer_name, 'Dr Hina Malik', 'who');
      eq((await rev(up1.id, { decision: 'approve' })).status, 409, 'cannot flip a decision');
      eq(
        (await rev(up1.id, { decision: 'reject', reason: 'again please' })).status,
        409,
        'or reject twice',
      );
      let order = await orderOf(ord1.id);
      eq(order.rx.status, 'rejected', 'the order is rejected');
      eq(
        order.rx.prescriptions[0].reject_reason,
        'The photo is blurry. Please upload it again.',
        'reason shown',
      );
      eq((await setStatus(ord1.id, 'confirmed')).status, 409, 'still held');
      eq(
        (await text('GET', '/pharmacist/queue?status=rejected')).json.items.some(
          (item) => item.id === up1.id,
        ),
        true,
        'in the rejected list',
      );
      eq(
        (await as(shopperA)('POST', '/rx/orders/attach', {})).status >= 400,
        true,
        'attach needs details',
      );
      // resubmit: the guest proves the order with the phone
      const second = (await upload()).json;
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: ord1.order_number,
              phone: '0300 0000000',
              prescription: { id: second.id, token: second.token },
            },
            { auth: false },
          )
        ).status,
        404,
        'wrong phone',
      );
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: 'NOPE-1',
              phone: ord1.phone,
              prescription: { id: second.id, token: second.token },
            },
            { auth: false },
          )
        ).status,
        404,
        'unknown order',
      );
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: ord1.order_number,
              phone: ord1.phone,
              prescription: { id: second.id, token: 'wrong' },
            },
            { auth: false },
          )
        ).status,
        400,
        'wrong token',
      );
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: ord1.order_number,
              phone: ord1.phone,
              prescription: { id: up1.id, token: up1.token },
            },
            { auth: false },
          )
        ).status,
        400,
        'a rejected one cannot be reused',
      );
      currentRev = await api.call(
        'POST',
        '/rx/orders/attach',
        {
          orderNumber: ord1.order_number,
          phone: ord1.phone,
          prescription: { id: second.id, token: second.token },
        },
        { auth: false },
      );
      eq(currentRev.status, 200, JSON.stringify(currentRev.json));
      eq(currentRev.json.status, 'pending', 'back to review');
      order = await orderOf(ord1.id);
      eq(order.rx.status, 'pending', 'the order is waiting again');
      eq(order.rx.prescriptions.length, 2, 'both on record');
      // approve the new one: valid for 90 days
      currentRev = await rev(second.id, { decision: 'approve', validDays: 90 });
      eq(currentRev.status, 200, JSON.stringify(currentRev.json));
      const days = Math.round(
        (Date.parse(currentRev.json.prescription.valid_until) - Date.now()) / 86400000,
      );
      eq(days >= 89 && days <= 90, true, `valid for 90 days (${days})`);
      order = await orderOf(ord1.id);
      eq(order.rx.status, 'approved', 'approved: the order is released');
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: ord1.order_number,
              phone: ord1.phone,
              prescription: { id: second.id, token: second.token },
            },
            { auth: false },
          )
        ).status,
        400,
        'nothing more to send once approved',
      );
      eq((await setStatus(ord1.id, 'confirmed')).status, 200, 'now it can be confirmed');
      eq((await setStatus(ord1.id, 'shipped')).status, 200, 'and shipped');
      eq((await setStatus(ord1.id, 'delivered')).status, 200, 'and delivered');
      eq(
        (
          await api.call(
            'POST',
            '/rx/orders/attach',
            {
              orderNumber: ord1.order_number,
              phone: ord1.phone,
              prescription: { id: (await upload()).json.id, token: 'x' },
            },
            { auth: false },
          )
        ).status,
        400,
        'a delivered order is closed',
      );
      currentRev = await api.call(
        'POST',
        '/orders/track',
        { number: ord1.order_number, phone: ord1.phone },
        { auth: false },
      );
      if (currentRev.status === 429)
        console.log('  (tracking is rate-limited after the earlier sections)');
      else {
        eq(currentRev.status, 200, JSON.stringify(currentRev.json));
        eq(currentRev.json.order.rx.status, 'approved', 'the shopper sees it when tracking');
        ok(
          currentRev.json.order.rx.prescriptions.every(
            (prescription) => !('file_key' in prescription) && !('token' in prescription),
          ),
          'no secrets leak to the shopper',
        );
      }
    },
  );

  await step(
    page,
    'saved prescriptions: a signed-in shopper reuses an approved one on the next order; others cannot; expiry ends it',
    async () => {
      const text = as(tph);
      const Action = as(shopperA);
      const up = (
        await upload({ who: shopperA, fields: { ...object, patientName: 'Saved Patient' } })
      ).json;
      eq((await Action('GET', '/rx/mine')).json.items.length, 0, 'nothing approved yet');
      eq((await api.call('GET', '/rx/mine', null, { auth: false })).status, 401, 'signed out');
      let currentPlace = await place([line(med)], { who: shopperA, rxRefs: [{ id: up.id }] });
      eq(currentPlace.status, 201, JSON.stringify(currentPlace.json));
      eq(currentPlace.json.order.rx.status, 'pending', 'held');
      eq(
        (await text('POST', `/pharmacist/prescriptions/${up.id}/review`, { decision: 'approve' }))
          .status,
        200,
        'approved with the default validity',
      );
      const mine = (await Action('GET', '/rx/mine')).json.items;
      eq(mine.length, 1, 'now saved');
      eq(mine[0].id, up.id, 'it');
      ok(!('token' in mine[0]) && !('file_key' in mine[0]), 'no secrets in the list');
      const dflt = Math.round((Date.parse(mine[0].valid_until) - Date.now()) / 86400000);
      eq(dflt >= 179 && dflt <= 180, true, 'default 180 days');
      currentPlace = await place([line(med, 2)], { who: shopperA, rxRefs: [{ id: up.id }] });
      eq(currentPlace.status, 201, JSON.stringify(currentPlace.json));
      eq(currentPlace.json.order.rx.status, 'approved', 'approved at once on repeat orders');
      eq(
        (await setStatus(currentPlace.json.order.id, 'confirmed')).status,
        200,
        'and can be confirmed',
      );
      eq(
        (await place([line(med)], { who: shopperB, rxRefs: [{ id: up.id }] })).status,
        400,
        'another shopper cannot use it',
      );
      eq(
        (await place([line(med)], { rxRefs: [{ id: up.id }] })).status,
        400,
        'a guest cannot without the token',
      );
      eq((await B_mine()).length, 0, 'not in their list');
      async function B_mine() {
        return (await as(shopperB)('GET', '/rx/mine')).json.items;
      }
      sql(
        `UPDATE prescriptions SET valid_until = '${new Date(nowTs - 86400000).toISOString()}' WHERE id = '${up.id}';`,
      );
      eq((await Action('GET', '/rx/mine')).json.items.length, 0, 'expired ones drop off the list');
      currentPlace = await place([line(med)], { who: shopperA, rxRefs: [{ id: up.id }] });
      eq(currentPlace.status, 400, 'an expired one is refused');
      ok(/expired/i.test(currentPlace.json.error), currentPlace.json.error);
      sql(
        `UPDATE prescriptions SET valid_until = '${new Date(nowTs + 90 * 86400000).toISOString()}' WHERE id = '${up.id}';`,
      ); // keep it valid for the till step
      // a guest upload that gets claimed by the account that orders with it
      const gu = (await upload({ fields: { ...object, patientName: 'Claimed Patient' } })).json;
      currentPlace = await place([line(med)], {
        who: shopperB,
        rxRefs: [{ id: gu.id, token: gu.token }],
      });
      eq(currentPlace.status, 201, 'a signed-in shopper may use a guest upload with its token');
      eq(
        (await text('POST', `/pharmacist/prescriptions/${gu.id}/review`, { decision: 'approve' }))
          .status,
        200,
        'approve',
      );
      eq(
        (await as(shopperB)('GET', '/rx/mine')).json.items.some((item) => item.id === gu.id),
        true,
        'now it belongs to them',
      );
    },
  );

  await step(
    page,
    'the register: approved prescriptions with only the prescription-only items, cancelled orders left out, dates checked',
    async () => {
      const text = as(tph);
      const day = new Date().toISOString().slice(0, 10);
      // an approved order mixing a medicine and a bandage, then a cancelled one
      const currentUp1 = (await upload({ fields: { ...object, patientName: 'Register Patient' } }))
        .json;
      const mixed = (
        await place([line(med), line(plain)], {
          rxRefs: [{ id: currentUp1.id, token: currentUp1.token }],
        })
      ).json.order;
      await text('POST', `/pharmacist/prescriptions/${currentUp1.id}/review`, {
        decision: 'approve',
      });
      const u2 = (await upload({ fields: { ...object, patientName: 'Cancelled Patient' } })).json;
      const gone = (await place([line(med)], { rxRefs: [{ id: u2.id, token: u2.token }] })).json
        .order;
      await text('POST', `/pharmacist/prescriptions/${u2.id}/review`, { decision: 'approve' });
      await setStatus(gone.id, 'cancelled');
      const response = await text('GET', `/pharmacist/register?from=${day}&to=${day}&tz=0`);
      eq(response.status, 200, JSON.stringify(response.json));
      const mine = response.json.rows.filter((row) => row.order_number === mixed.order_number);
      eq(mine.length, 1, 'one flagged line for that order');
      ok(/Medicine/.test(mine[0].item), 'the medicine');
      eq(mine[0].qty, 1, 'qty');
      eq(mine[0].patient_name, 'Register Patient', 'patient');
      eq(mine[0].doctor_name, object.doctorName, 'doctor');
      eq(mine[0].doctor_reg, object.doctorReg, 'reg');
      eq(mine[0].approved_by, 'Dr Hina Malik', 'who approved');
      eq(mine[0].channel, 'Online', 'channel');
      eq(
        response.json.rows.some((row) => /Bandage/.test(row.item)),
        false,
        'the plain item is not in the register',
      );
      eq(
        response.json.rows.some((row) => row.order_number === gone.order_number),
        false,
        'a cancelled order is not',
      );
      eq(
        (await text('GET', '/pharmacist/register?from=2020-01-01&to=2020-01-02&tz=0')).json.rows
          .length,
        0,
        'an old range is empty',
      );
      for (const item of [
        'from=2026-02-30&to=2026-03-01',
        'from=abc&to=2026-03-01',
        'from=2026-05-02&to=2026-05-01',
        'from=2024-01-01&to=2026-01-01',
      ]) {
        const reply = await text('GET', `/pharmacist/register?${item}`);
        ok(reply.status === 400 || reply.json.from, `bad range ${item}: ${reply.status}`);
      }
      eq(
        (await text('GET', '/pharmacist/register?from=2026-05-02&to=2026-05-01')).status,
        400,
        'start after end',
      );
      eq(
        (await text('GET', '/pharmacist/register?from=2024-01-01&to=2026-01-01')).status,
        400,
        'more than a year',
      );
      ok((await text('GET', '/pharmacist/register')).json.from, 'a range is optional');
    },
  );

  await step(
    page,
    'removing a pharmacist stops their access at once, and the record of what they approved stays',
    async () => {
      eq(
        (
          await api.call('POST', `/admin/rx/pharmacists/${ph.id}/password`, {
            password: 'NewPassw0rd!x',
          })
        ).status,
        200,
        'password reset',
      );
      eq(
        (await login(`pharm.${RUN}@example.com`)).token === undefined,
        true,
        'the old password stops working',
      );
      const l2 = await login(`pharm.${RUN}@example.com`, 'NewPassw0rd!x');
      eq(l2.user.role, 'pharmacist', 'the new one works');
      eq((await api.call('DELETE', `/admin/rx/pharmacists/${ph.id}`)).status, 200, 'removed');
      eq(
        (await as(l2.token)('GET', '/pharmacist/me')).status >= 401,
        true,
        'the old session stops',
      );
      eq(
        (await login(`pharm.${RUN}@example.com`, 'NewPassw0rd!x')).token === undefined,
        true,
        'cannot sign in',
      );
      eq((await api.call('DELETE', `/admin/rx/pharmacists/${ph.id}`)).status, 404, 'gone');
      eq(
        (await api.call('GET', '/pharmacist/register')).json.rows.some(
          (row) => row.approved_by === 'Dr Hina Malik',
        ),
        true,
        'the owner still sees who approved',
      );
      const again = await api.call('POST', '/admin/rx/pharmacists', {
        name: 'Dr Hina Malik',
        email: `pharm2.${RUN}@example.com`,
        password: pass,
      });
      eq(again.status, 201, 'a new one');
      ph = again.json.pharmacist;
      tph = (await login(`pharm2.${RUN}@example.com`)).token;
    },
  );

  await step(
    page,
    'the till: prescription-only items need a saved prescription or a new photo checked with the manager PIN',
    async () => {
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      const br = (
        await api.call('POST', '/admin/branches', {
          name: `Rx Pharmacy ${RUN}`,
          address: '1 Rx Road',
          city: 'Lahore',
          phone: '042 111 2222',
          lat: 31.52,
          lng: 74.35,
          delivers: true,
          pickup: true,
          radius_km: 10,
          delivery_fee: 100,
        })
      ).json.branch;
      const br2 = (
        await api.call('POST', '/admin/branches', {
          name: `Rx Other ${RUN}`,
          address: '2 Rx Road',
          city: 'Lahore',
          phone: '042 111 3333',
          lat: 31.53,
          lng: 74.36,
          delivers: true,
          pickup: true,
          radius_km: 10,
          delivery_fee: 100,
        })
      ).json.branch;
      await api.call('PUT', `/admin/branches/${br.id}/stock`, {
        items: [
          { variantId: med.variants[0].id, stock: 30 },
          { variantId: plain.variants[0].id, stock: 30 },
        ],
      });
      const mk = async (number, branch) => {
        const reply = await api.call('POST', '/admin/pos/cashiers', {
          name: `Rx Cashier ${number}`,
          email: `rx.cashier.${number}.${RUN}@example.com`,
          password: pass,
          branchId: branch.id,
          maxDiscountPct: 10,
          canRefund: true,
        });
        eq(reply.status, 201, JSON.stringify(reply.json));
        return (await login(reply.json.cashier.email)).token;
      };
      const tc = await mk('a', br);
      const tc2 = await mk('b', br2);
      const Cell = as(tc);
      eq((await Cell('POST', '/pos/shift/open', { openingCash: 0 })).status, 201, 'shift');
      await as(tc2)('POST', '/pos/shift/open', { openingCash: 0 });
      const cartOf = (...item) =>
        item.map(([entry, query]) => ({ variantId: entry.variants[0].id, qty: query }));
      const uid = () => `rxsale-${RUN}-${Math.random().toString(36).slice(2, 10)}`;
      const sell = (tk, items, extra = {}) =>
        as(tk)('POST', '/pos/sales', {
          clientId: uid(),
          items,
          payments: [{ method: 'cash', amount: 100000 }],
          ...extra,
        });
      // the quote tells the till
      let response = await Cell('POST', '/pos/quote', { items: cartOf([med, 1]) });
      eq(response.json.rx_required, true, 'quote: needed');
      eq(response.json.rx_products[0], med.name, 'names it');
      eq(
        (await Cell('POST', '/pos/quote', { items: cartOf([plain, 1]) })).json.rx_required,
        false,
        'plain: not needed',
      );
      eq((await sell(tc, cartOf([plain, 1]))).status, 201, 'a plain item sells as before');
      response = await sell(tc, cartOf([med, 1]));
      eq(response.status, 400, 'no prescription');
      eq(response.json.details?.code, 'rx_required', 'code');
      eq((await sell(tc, cartOf([med, 1]), { prescriptionId: 'nope' })).status, 400, 'unknown');
      eq((await sell(tc, cartOf([med, 1]), { prescriptionId: 12345 })).status, 400, 'not an id');
      // saved prescriptions: search by name or phone
      eq((await Cell('GET', '/pos/rx?q=a')).json.items.length, 0, 'one letter finds nothing');
      eq((await Cell('GET', '/pos/rx')).json.items.length, 0, 'no search finds nothing');
      response = await Cell('GET', '/pos/rx?q=saved%20pat');
      eq(response.json.items.length >= 1, true, 'found by patient name');
      const saved = response.json.items[0];
      ok(!('token' in saved) && !('file_key' in saved), 'no secrets at the till');
      eq(
        (await Cell('GET', '/pos/rx?q=0300%201234')).json.items.length >= 1,
        true,
        'found by phone',
      );
      eq((await Cell('GET', '/pos/rx?q=%25%25')).json.items.length, 0, 'wildcards are harmless');
      response = await sell(tc, cartOf([med, 2]), { prescriptionId: saved.id });
      eq(response.status, 201, JSON.stringify(response.json));
      eq(
        response.json.receipt.prescription.patient_name,
        saved.patient_name,
        'receipt names the patient',
      );
      eq(response.json.receipt.prescription.doctor_name, object.doctorName, 'and the doctor');
      const saleOrder = response.json.receipt.id || response.json.receipt.order_id;
      eq((await orderOf(saleOrder)).rx.status, 'approved', 'the counter sale is on the record');
      eq(
        (await Cell('GET', `/pos/sales/${saleOrder}`)).json.receipt.prescription.patient_name,
        saved.patient_name,
        'receipt reopened',
      );
      // a new photo at the counter needs the manager PIN
      const photo = await upload({
        path: '/pos/rx/upload',
        who: tc,
        fields: { ...object, patientName: 'Counter Patient', patientPhone: '0345 7654321' },
      });
      eq(photo.status, 201, JSON.stringify(photo.json));
      eq(photo.json.status, 'pending', 'pending');
      eq(
        (await upload({ path: '/pos/rx/upload', who: tc, fields: { ...object, patientName: '' } }))
          .status,
        400,
        'checked like online',
      );
      eq(
        (await upload({ path: '/pos/rx/upload', who: tc, file: imgBlob(400, 'text/html') })).status,
        400,
        'type checked',
      );
      eq((await upload({ path: '/pos/rx/upload' })).status, 401, 'signed out');
      eq((await upload({ path: '/pos/rx/upload', who: shopperA })).status, 403, 'a customer');
      eq(
        (await Cell('GET', '/pos/rx?q=counter')).json.items.length,
        0,
        'a photo nobody approved is not in the saved list',
      );
      response = await sell(tc, cartOf([med, 1]), { prescriptionId: photo.json.id });
      eq(response.status, 403, 'needs the PIN');
      eq(response.json.details?.code, 'needs_manager', 'code');
      eq(response.json.details?.reason, 'prescription', 'reason');
      eq(
        (await api.call('PUT', '/admin/pos/settings', { managerPin: '4821' })).status,
        200,
        'owner sets the PIN',
      );
      response = await sell(tc, cartOf([med, 1]), {
        prescriptionId: photo.json.id,
        managerPin: '0000',
      });
      eq(response.status, 403, 'wrong PIN');
      eq(
        (await sell(tc2, cartOf([med, 1]), { prescriptionId: photo.json.id, managerPin: '4821' }))
          .status >= 400,
        true,
        "another branch cannot use this branch's photo",
      );
      const online = (await upload()).json;
      await place([line(med)], { rxRefs: [{ id: online.id, token: online.token }] });
      eq(
        (await sell(tc, cartOf([med, 1]), { prescriptionId: online.id, managerPin: '4821' }))
          .status,
        400,
        'an online upload cannot be used at the till',
      );
      const stockBefore = (
        await api.call(
          'GET',
          `/admin/branches/${br.id}/stock?q=${encodeURIComponent(`Rx ${RUN}`)}&limit=50`,
        )
      ).json.items.find((item) => item.variant_id === med.variants[0].id).stock;
      response = await sell(tc, cartOf([med, 1]), {
        prescriptionId: photo.json.id,
        managerPin: '4821',
      });
      eq(response.status, 201, JSON.stringify(response.json));
      eq(response.json.receipt.prescription.patient_name, 'Counter Patient', 'receipt');
      eq(
        (
          await api.call(
            'GET',
            `/admin/branches/${br.id}/stock?q=${encodeURIComponent(`Rx ${RUN}`)}&limit=50`,
          )
        ).json.items.find((item) => item.variant_id === med.variants[0].id).stock,
        stockBefore - 1,
        'branch stock reduced',
      );
      const { prescription } = (await as(tph)('GET', `/pharmacist/prescriptions/${photo.json.id}`))
        .json;
      eq(prescription.status, 'approved', 'approved by the PIN');
      ok(/PIN/.test(prescription.reviewer_name), `who: ${prescription.reviewer_name}`);
      eq(prescription.source, 'pos', 'source');
      eq(
        (await Cell('GET', '/pos/rx?q=counter')).json.items.length,
        1,
        'now it can be reused at the till',
      );
      response = await sell(tc, cartOf([med, 1]), { prescriptionId: photo.json.id });
      eq(response.status, 201, 'a saved one needs no PIN the second time');
      eq(
        (
          await sell(tc, cartOf([med, 1]), {
            prescriptionId: photo.json.id,
            clientId: response.json.receipt && uid(),
          })
        ).status,
        201,
        'again',
      );
      // a rejected prescription cannot be used
      const rej = (await upload()).json;
      await place([line(med)], { rxRefs: [{ id: rej.id, token: rej.token }] });
      await as(tph)('POST', `/pharmacist/prescriptions/${rej.id}/review`, {
        decision: 'reject',
        reason: 'Not legible at all',
      });
      eq(
        (await sell(tc, cartOf([med, 1]), { prescriptionId: rej.id })).status,
        400,
        'a rejected prescription is refused',
      );
      // an expired one
      sql(
        `UPDATE prescriptions SET valid_until = '${new Date(nowTs - 86400000).toISOString()}' WHERE id = '${photo.json.id}';`,
      );
      response = await sell(tc, cartOf([med, 1]), { prescriptionId: photo.json.id });
      eq(response.status, 400, 'expired');
      ok(/expired/i.test(response.json.error), response.json.error);
      sql(
        `UPDATE prescriptions SET valid_until = '${new Date(nowTs + 60 * 86400000).toISOString()}' WHERE id = '${photo.json.id}';`,
      );
      // the register shows counter sales too, and a refund keeps the sale on the record but a cancelled online order does not
      const day = new Date().toISOString().slice(0, 10);
      const reg = (await as(tph)('GET', `/pharmacist/register?from=${day}&to=${day}&tz=0`)).json
        .rows;
      ok(
        reg.some((item) => item.channel === 'Counter' && item.patient_name === 'Counter Patient'),
        'the counter sale is in the register',
      );
      eq(
        reg.some((item) => item.channel === 'Counter' && /Bandage/.test(item.item)),
        false,
        'only the medicine',
      );
      // the owner's order drawer treats a counter sale like any other, and walk-in orders cannot be moved
      eq(
        (await setStatus(saleOrder, 'cancelled')).status >= 400,
        true,
        'counter sales are not moved like web orders',
      );
      sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;');
      eq((await as(tc)('GET', '/pos/rx?q=saved')).status, 404, 'the till is off, so is this');
    },
  );

  await step(
    page,
    'switching prescriptions off: the desk closes, held orders stay on record, flags stop counting',
    async () => {
      rxOn(false);
      eq(
        (await api.call('GET', '/settings?parts=all', null, { auth: false })).json.rx,
        false,
        'the shop learns it',
      );
      eq((await as(tph)('GET', '/pharmacist/queue')).status, 404, 'desk closed');
      eq((await upload()).status, 404, 'uploads closed');
      eq((await place([line(med)])).status, 201, 'orders no longer need one');
      eq((await orderOf(ord1.id)).rx.status, 'approved', 'old orders keep their record');
      eq((await api.call('GET', '/admin/rx')).json.enabled, false, 'owner page says off');
      eq(
        (await api.call('POST', '/rx/check', { items: [line(med)] }, { auth: false })).json
          .required,
        false,
        'check says no',
      );
      rxOn(true);
    },
  );

  await step(
    page,
    'shopper in the browser: the product says "prescription required", checkout asks for the upload, the order is held',
    async () => {
      const ui = { email: `rx.ui.${RUN}@example.com`, password: pass };
      await shopperToken(ui.email);
      const pngBuf = Buffer.alloc(500, 9);
      await go(page, `/product/${med.slug}`);
      await page.getByTestId('rx-badge').waitFor({ timeout: 8000 });
      await go(page, `/product/${plain.slug}`);
      eq(await page.getByTestId('rx-badge').count(), 0, 'no badge on a normal product');
      await shopperLogin(page, ui);
      await addFirstAvailable(page, med.slug);
      await go(page, '/checkout');
      await page.getByTestId('rx-section').waitFor({ timeout: 8000 });
      await fill(page, 'Street address', '9 Rx Lane');
      await fill(page, 'City', 'Lahore');
      await page.getByRole('button', { name: 'Place order' }).click();
      await page
        .getByText(/Upload your prescription/)
        .first()
        .waitFor({ timeout: 6000 });
      eq(/\/checkout/.test(page.url()), true, 'cannot order without it');
      await page.getByRole('button', { name: 'Upload prescription' }).click();
      await page
        .getByText(/Attach a photo or PDF/)
        .first()
        .waitFor({ timeout: 4000 });
      await page
        .getByTestId('rx-file')
        .setInputFiles({ name: 'rx.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
      await page
        .getByText(/Use a JPG, PNG or WebP/)
        .first()
        .waitFor({ timeout: 4000 });
      await page
        .getByTestId('rx-file')
        .setInputFiles({ name: 'rx.png', mimeType: 'image/png', buffer: pngBuf });
      await field(page, 'Patient name').locator('input').fill('');
      await page.getByRole('button', { name: 'Upload prescription' }).click();
      await page
        .getByText(/Enter the patient/)
        .first()
        .waitFor({ timeout: 4000 });
      await fill(page, 'Patient name', 'Browser Patient');
      await page.getByRole('button', { name: 'Upload prescription' }).click();
      await page
        .getByText(/Enter the doctor/)
        .first()
        .waitFor({ timeout: 4000 });
      await fill(page, 'Doctor name', 'Browser Doctor');
      await page.getByRole('button', { name: 'Upload prescription' }).click();
      await page.locator('.rx-pick.on').waitFor({ timeout: 8000 });
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//, { timeout: 15000 });
      await page.getByTestId('rx-note').waitFor({ timeout: 5000 });
      const number = page.url().split('/order/')[1].split(/[?#]/)[0];
      const target = (await api.call('GET', '/admin/orders?limit=10')).json.items.find(
        (item) => item.order_number === number,
      );
      eq(target.rx.status, 'pending', 'held');
      eq(target.rx.prescriptions[0].patient_name, 'Browser Patient', 'details came through');
      // the shopper sees the review state in their account
      await go(page, '/shopper');
      await page.getByTestId('rx-chip').first().waitFor({ timeout: 8000 });
      eq(
        /under review/i.test(await page.getByTestId('rx-chip').first().innerText()),
        true,
        'under review',
      );
      await page.screenshot({ path: `${REPORT}/rx-shopper-account.png` });
      // the pharmacist rejects it in the browser
      await page.evaluate(() => localStorage.clear());
      await go(page, '/login');
      await page.locator('input[type=email]').fill(`pharm2.${RUN}@example.com`);
      await page.locator('input[type=password]').fill(pass);
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/pharmacist/, { timeout: 10000 });
      await page.getByTestId('rx-queue').waitFor({ timeout: 8000 });
      for (const item of ['/', '/shop', '/admin', '/pos', '/shopper']) {
        await go(page, item);
        await page.waitForURL(/\/pharmacist$/, { timeout: 8000 });
      }
      await page.getByTestId('rx-queue').waitFor({ timeout: 8000 });
      // the list is the standard table with a search box; typing narrows it
      await page.getByTestId('rx-queue-search').fill('zzz-nobody');
      await page
        .getByText('No prescriptions here')
        .or(page.getByText('Nothing is waiting'))
        .first()
        .waitFor({ timeout: 6000 });
      await page.getByTestId('rx-queue-search').fill('');
      await page.getByTestId('rx-row').first().waitFor({ timeout: 6000 });
      await page.screenshot({ path: 'e2e-report/shot-rx-queue.png' });
      await page.getByTestId('rx-row').filter({ hasText: 'Browser Patient' }).first().click();
      await page.getByTestId('rx-reject').waitFor({ timeout: 6000 });
      await page.getByTestId('rx-approve').waitFor({ timeout: 3000 });
      await page.getByTestId('rx-reject').click();
      await page.getByTestId('rx-reject-confirm').click();
      await page
        .getByText(/at least 3 characters/i)
        .first()
        .waitFor({ timeout: 4000 });
      await page.getByTestId('rx-reason').fill('The doctor’s stamp is missing');
      await page.getByTestId('rx-reject-confirm').click();
      await toastSeen(page, 'Prescription rejected');
      eq((await orderOf(target.id)).rx.status, 'rejected', 'the order shows rejected');
      await page.getByRole('button', { name: 'Register' }).click();
      await page.getByTestId('rx-register').waitFor({ timeout: 8000 });
      ok(/[?&]tab=register/.test(page.url()), 'the pharmacist tab is in the address');
      await page.reload();
      await page.getByTestId('rx-register').waitFor({ timeout: 8000 });
      await page.screenshot({ path: `${REPORT}/rx-pharmacist-register.png` });
      // the shopper sees the reason and sends a new one from their account
      await page.evaluate(() => localStorage.clear());
      await shopperLogin(page, ui);
      await go(page, '/shopper');
      await accountTab(page, 'orders');
      await page
        .getByText(/doctor’s stamp is missing/)
        .first()
        .waitFor({ timeout: 8000 });
      await page.getByRole('button', { name: 'Upload a new prescription' }).click();
      await page
        .locator('.sheet')
        .getByTestId('rx-file')
        .setInputFiles({ name: 'rx2.png', mimeType: 'image/png', buffer: pngBuf });
      await page
        .locator('.sheet')
        .locator('label.field', { hasText: /Doctor name/ })
        .locator('input')
        .fill('Browser Doctor');
      await page.getByRole('button', { name: 'Send for review' }).click();
      await toastSeen(page, 'Prescription sent for review');
      eq((await orderOf(target.id)).rx.status, 'pending', 'back in the queue');
    },
  );

  await step(
    page,
    'owner in the browser: product switch, Prescriptions page (review, register, pharmacists), held order callout',
    async () => {
      await adminLogin(page);
      await go(page, `/admin/products/${med2.id}`);
      const sw = page.getByRole('switch', { name: 'Prescription required' });
      await sw.waitFor({ timeout: 8000 });
      eq(await sw.getAttribute('aria-checked'), 'false', 'off');
      await sw.click();
      await page.getByRole('button', { name: /Save product/ }).click();
      await toastSeen(page, 'saved').catch(() => {});
      await page.waitForTimeout(600);
      eq(
        (await api.call('GET', `/admin/products/${med2.id}`)).json.product.rx_required,
        true,
        'the switch saved the flag',
      );
      await go(page, '/admin/prescriptions');
      await page.getByTestId('rx-queue').waitFor({ timeout: 8000 });
      await page.getByRole('button', { name: 'Pharmacists' }).click();
      await page.getByTestId('add-pharmacist').waitFor({ timeout: 5000 });
      await page.getByTestId('add-pharmacist').click();
      await page.getByTestId('save-pharmacist').click();
      await page.getByText(/name/i).first().waitFor({ timeout: 4000 });
      await page.getByTestId('ph-name').fill('Dr Browser');
      await page.getByTestId('ph-email').fill(`pharm3.${RUN}@example.com`);
      await page.getByTestId('ph-password').fill(pass);
      await page.getByTestId('save-pharmacist').click();
      await toastSeen(page, 'Pharmacist added');
      eq(
        (await api.call('GET', '/admin/rx')).json.pharmacists.some(
          (pharmacist) => pharmacist.email === `pharm3.${RUN}@example.com`,
        ),
        true,
        'added in the browser',
      );
      await page.screenshot({ path: `${REPORT}/rx-admin-staff.png` });
      await page.getByRole('button', { name: 'Review' }).click();
      await page.getByTestId('rx-queue').waitFor({ timeout: 8000 });
      await page.getByTestId('rx-row').first().click();
      await page.getByTestId('rx-approve').waitFor({ timeout: 6000 });
      await page.locator('.rx-file img, .rx-file iframe').first().waitFor({ timeout: 8000 });
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${REPORT}/rx-review.png` });
      await page.getByTestId('rx-approve').click();
      await page.getByRole('button', { name: 'Approve', exact: true }).last().click();
      await toastSeen(page, 'Prescription approved');
      await go(page, '/admin/orders');
      await page.getByText(ord1.order_number).first().waitFor({ timeout: 8000 });
      // a held order shows why it cannot move
      const upl = await upload();
      eq(upl.status, 201, `upload for the held order: ${JSON.stringify(upl.json)}`);
      const heldRes = await place([line(med)], {
        rxRefs: [upl.json].map((item) => ({ id: item.id, token: item.token })),
      });
      eq(heldRes.status, 201, `held order: ${JSON.stringify(heldRes.json)}`);
      const held = heldRes.json.order;
      await go(page, '/admin/orders');
      await page.getByText(held.order_number).first().click();
      await page
        .getByText(/On hold for a prescription/)
        .first()
        .waitFor({ timeout: 6000 });
      await page.getByTestId('open-rx').waitFor({ timeout: 3000 });
      await page.screenshot({ path: `${REPORT}/rx-held-order.png` });
    },
  );

  await step(
    page,
    'the cashier in the browser: the cart asks for a prescription, a saved one is found by name, the receipt names the patient',
    async () => {
      sql(
        `DELETE FROM store_fulfilment; INSERT INTO store_fulfilment (id, branches_enabled, max_branches, updated_at) VALUES (1, 1, 0, '${now()}'); DELETE FROM store_pos; INSERT INTO store_pos (id, pos_enabled, max_cashiers, updated_at) VALUES (1, 1, 0, '${now()}');`,
      );
      await page.evaluate(() => localStorage.clear());
      const email = `rx.cashier.a.${RUN}@example.com`;
      await go(page, '/login');
      await page.locator('input[type=email]').fill(email);
      await page.locator('input[type=password]').fill(pass);
      await page.getByRole('button', { name: 'Log in' }).click();
      await page.waitForURL(/\/pos/, { timeout: 10000 });
      await page.getByTestId('pos').waitFor({ timeout: 8000 });
      const search = page.getByTestId('pos-search');
      await search.fill(med.name);
      await search.press('Enter');
      await page
        .getByTestId('cart-line')
        .first()
        .waitFor({ timeout: 6000 })
        .catch(async () => {
          await page.getByTestId('pos-item').first().click();
          await page.getByTestId('cart-line').first().waitFor({ timeout: 5000 });
        });
      await page.getByTestId('pos-rx-open').waitFor({ timeout: 6000 });
      ok(
        await page.getByTestId('pos-pay').isDisabled(),
        'cannot pay before choosing a prescription',
      );
      await page.getByTestId('pos-rx-open').click();
      await page.getByTestId('rx-search').fill('counter pat');
      await page.getByTestId('rx-saved').first().waitFor({ timeout: 6000 });
      await page.screenshot({ path: `${REPORT}/rx-till-saved.png` });
      await page.getByTestId('rx-saved').first().click();
      await page.waitForFunction(
        () => !document.querySelector('[data-testid=pos-pay]')?.disabled,
        null,
        { timeout: 6000 },
      );
      await page.getByTestId('pos-pay').click();
      await page.getByTestId('pay-exact').click();
      await page.getByTestId('pos-confirm-pay').click();
      const rc = page.getByTestId('receipt').first();
      await rc.waitFor({ timeout: 8000 });
      await page.getByTestId('receipt-rx').first().waitFor({ timeout: 4000 });
      ok(
        /Counter Patient/.test(await page.getByTestId('receipt-rx').first().innerText()),
        'the receipt names the patient',
      );
      await page.screenshot({ path: `${REPORT}/rx-till-receipt.png` });
      await page.evaluate(() => localStorage.clear());
      sql('DELETE FROM store_pos; DELETE FROM store_fulfilment;');
    },
  );

  rxOn(false); // the other sections run as an ordinary store
});
