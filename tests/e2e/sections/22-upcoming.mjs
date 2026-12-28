import { execFileSync } from 'node:child_process';
import {
  RUN,
  adminLogin,
  api,
  eq,
  go,
  ok,
  section,
  shopperToken,
  step,
  toastSeen,
} from '../harness.mjs';

section('upcoming', async (page) => {
  const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
  const day = 864e5;
  const make = (number, extra) =>
    api.call('POST', '/admin/products', {
      category_id: cat.id,
      name: `Soon ${RUN} ${number}`,
      price: 4500,
      cost_price: 2000,
      is_active: true,
      variants: [{ size: 'Standard', color: 'Standard', stock: 5, price: '' }],
      ...extra,
    });
  const pub = (slug) => api.call('GET', `/products/${slug}`, null, { auth: false });
  const list = (query = '') =>
    api.call('GET', `/products?limit=48&q=${encodeURIComponent(`Soon ${RUN}`)}${query}`, null, {
      auth: false,
    });
  const order = (variantId) =>
    api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Early Bird', email: `early.${RUN}@example.com`, phone: '03001230000' },
        shipping: { address: '1 Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId, qty: 1 }],
      },
      { auth: false },
    );
  let known;
  let tba;
  let hidden;
  const STATE = process.env.E2E_STATE;
  const resetTries = () => {
    if (STATE)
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
          "DELETE FROM track_attempts WHERE ip LIKE 'notify:%'",
        ],
        { stdio: 'ignore' },
      );
  };

  await step(
    page,
    'an upcoming product with a known price shows its price but nothing to buy',
    async () => {
      const currentMake = await make('known', {
        upcoming: true,
        launch_at: new Date(Date.now() + 7 * day).toISOString(),
      });
      eq(currentMake.status, 201, JSON.stringify(currentMake.json));
      known = currentMake.json.product;
      const { product } = (await pub(known.slug)).json;
      eq(product.upcoming, true, 'upcoming');
      eq(product.price, 4500, 'price is shown');
      eq(product.price_tba, false, 'price is not hidden');
      ok(
        product.variants.every((variant) => variant.stock === 0),
        'stock is not shown',
      );
      ok(!('cost_price' in product), 'no cost price');
    },
  );
  await step(
    page,
    'an upcoming product with the price to be announced hides the price completely',
    async () => {
      const currentMake = await make('tba', {
        upcoming: true,
        price_tba: true,
        price: '',
        compare_at_price: 9000,
      });
      eq(currentMake.status, 201, JSON.stringify(currentMake.json));
      tba = currentMake.json.product;
      const { product } = (await pub(tba.slug)).json;
      eq(product.price, null, 'no price');
      eq(product.compare_at_price, null, 'no old price');
      eq(product.price_tba, true, 'flag');
      ok(
        product.variants.every((variant) => variant.price === null && variant.stock === 0),
        'no variant prices',
      );
      ok(
        !JSON.stringify(product).includes('9000') && !JSON.stringify(product).includes('2000'),
        'no hidden numbers leak',
      );
      eq(product.launch_at, null, 'date to be announced');
    },
  );
  await step(
    page,
    'the shop lists them with the right flags; price filters and sorting ignore the missing price',
    async () => {
      const { items } = (await list()).json;
      const key = items.find((item) => item.slug === known.slug);
      const text = items.find((item) => item.slug === tba.slug);
      ok(key && text, 'both are listed');
      eq(key.upcoming, true, 'known upcoming');
      eq(key.price, 4500, 'known price');
      eq(text.price, null, 'tba price');
      eq(text.price_tba, true, 'tba flag');
      eq(text.total_stock, 0, 'no stock shown');
      eq(
        (await list('&sort=price_asc')).json.items.at(-1).slug,
        tba.slug,
        'unpriced goes last (low to high)',
      );
      eq(
        (await list('&sort=price_desc')).json.items.at(-1).slug,
        tba.slug,
        'unpriced goes last (high to low)',
      );
      ok(
        !(await list('&minPrice=1')).json.items.some((item) => item.slug === tba.slug),
        'a price filter leaves it out',
      );
      ok((await list('&availability=upcoming')).json.items.length >= 2, 'coming soon filter');
      ok(
        !(await list('&availability=available')).json.items.some(
          (item) => item.slug === known.slug,
        ),
        'available filter leaves it out',
      );
    },
  );
  await step(page, 'it cannot be bought, even with a hand-made order', async () => {
    const currentOrder = await order(known.variants[0].id);
    eq(currentOrder.status, 400, `known price refused: ${JSON.stringify(currentOrder.json)}`);
    ok(/not on sale yet/.test(currentOrder.json.error), 'plain message');
    eq((await order(tba.variants[0].id)).status, 400, 'tba refused');
    eq(
      (await api.call('GET', `/admin/products/${known.id}`)).json.product.variants[0].stock,
      5,
      'stock untouched',
    );
  });
  await step(
    page,
    'a product set to stay hidden until launch does not exist for shoppers',
    async () => {
      const currentMake = await make('hidden', {
        upcoming: true,
        teaser: false,
        launch_at: new Date(Date.now() + 3 * day).toISOString(),
      });
      hidden = currentMake.json.product;
      eq((await pub(hidden.slug)).status, 404, 'no product page');
      ok(!(await list()).json.items.some((item) => item.slug === hidden.slug), 'not in the shop');
      eq((await order(hidden.variants[0].id)).status, 400, 'not orderable');
    },
  );
  await step(
    page,
    'it goes on sale by itself when the launch date passes; with no price it stays coming soon',
    async () => {
      const past = new Date(Date.now() - 60000).toISOString();
      const put = (med, extra) =>
        api.call('PUT', `/admin/products/${med.id}`, {
          category_id: cat.id,
          name: med.name,
          price: 4500,
          is_active: true,
          variants: [{ id: med.variants[0].id, size: 'Standard', color: 'Standard', stock: 5 }],
          ...extra,
        });
      eq((await put(known, { upcoming: true, launch_at: past })).status, 200, 'saved');
      const { product } = (await pub(known.slug)).json;
      eq(product.upcoming, false, 'launched');
      eq(product.variants[0].stock, 5, 'stock is real now');
      const currentOrder = await order(known.variants[0].id);
      eq(currentOrder.status, 201, `can be bought: ${JSON.stringify(currentOrder.json)}`);
      eq(
        (await put(tba, { upcoming: true, price_tba: true, price: '', launch_at: past })).status,
        200,
        'saved',
      );
      eq(
        (await pub(tba.slug)).json.product.upcoming,
        true,
        'no price yet: still coming soon after its date',
      );
      eq(
        (await put(hidden, { upcoming: true, teaser: false, launch_at: past })).status,
        200,
        'saved',
      );
      eq((await pub(hidden.slug)).status, 200, 'hidden one appears at launch');
      eq((await put(tba, {})).status, 200, 'seller turns coming soon off and sets the price');
      eq((await pub(tba.slug)).json.product.price, 4500, 'now sold at its price');
    },
  );
  await step(
    page,
    '"Notify me" saves an email once, validates it, and only works for upcoming products',
    async () => {
      const up = (await make('notify', { upcoming: true, price_tba: true, price: '' })).json
        .product;
      const email = `waiting.${RUN}@example.com`;
      const tok = await shopperToken(email);
      const as = (slug, text) =>
        api.call(
          'POST',
          `/products/${slug}/notify`,
          {},
          { auth: false, headers: text ? { authorization: `Bearer ${text}` } : {} },
        );
      eq((await as(up.slug)).status, 401, 'signing in is required');
      eq((await as(up.slug, tok)).status, 201, 'saved');
      eq((await as(up.slug, tok)).status, 201, 'again is fine');
      eq((await as(tba.slug, tok)).status, 404, 'normal product');
      const { items } = (await api.call('GET', `/admin/products/${up.id}/notify`)).json;
      eq(items.length, 1, 'one row');
      eq(items[0].email, email, 'lower case');
      eq(
        (await api.call('GET', `/admin/products/${up.id}/notify`, null, { auth: false })).status,
        401,
        'admin only',
      );
    },
  );
  await step(
    page,
    'the people waiting are emailed when the admin makes a product available, restocks it, or sets its price',
    async () => {
      const MAIL = process.env.E2E_MAIL;
      if (!MAIL) return; // needs the mail stand-in that node tests/e2e/run.mjs starts
      const mails = async () => await (await fetch(`${MAIL}/_sent`)).json();
      const waitMail = async (to, re) => {
        for (let index = 0; index < 30; index++) {
          if ((await mails()).some((item) => item.to.includes(to) && re.test(item.subject))) return;
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        throw new Error(`no email to ${to} matching ${re}`);
      };
      const waiting = async (id) =>
        (await api.call('GET', `/admin/products/${id}/notify`)).json.items.length;
      const putP = (currentMed, { stock = 5, ...extra }) =>
        api.call('PUT', `/admin/products/${currentMed.id}`, {
          category_id: cat.id,
          name: currentMed.name,
          price: 4500,
          is_active: true,
          variants: [{ id: currentMed.variants[0].id, size: 'Standard', color: 'Standard', stock }],
          ...extra,
        });
      resetTries(); // the per-address limit is tested on its own below
      const join = async (slug, email) =>
        api.call(
          'POST',
          `/products/${slug}/notify`,
          {},
          { auth: false, headers: { authorization: `Bearer ${await shopperToken(email)}` } },
        );
      const text = `wa.${RUN}@example.com`;
      const content = `wb.${RUN}@example.com`;

      // price to be announced -> a price (still coming soon): told, and kept on the list
      const { product } = (await make('mail-tba', { upcoming: true, price_tba: true, price: '' }))
        .json;
      eq((await join(product.slug, text)).status, 201, 'a joins');
      eq((await join(product.slug, content)).status, 201, 'b joins');
      let currentPutP = await putP(product, { upcoming: true, price_tba: false, price: 4500 });
      eq(currentPutP.status, 200, JSON.stringify(currentPutP.json));
      eq(currentPutP.json.notices[0].kind, 'product_price_announced', 'price announced event');
      eq(currentPutP.json.notices[0].sending, 2, 'two emails');
      await waitMail(text, /price of .* is announced/);
      await waitMail(content, /price of .* is announced/);
      eq(await waiting(product.id), 2, 'still waiting: it is not on sale yet');
      // saving again without a change sends nothing more
      currentPutP = await putP(product, { upcoming: true, price: 4500 });
      eq(currentPutP.json.notices.length, 0, 'no change, no email');
      // upcoming -> available but with no stock: no email yet
      currentPutP = await putP(product, { stock: 0 });
      eq(currentPutP.json.notices.length, 0, 'available but sold out: not announced');
      eq(
        (await api.call('POST', `/admin/products/${product.id}/notify/send`)).status,
        400,
        'send now needs stock',
      );
      // sold out -> in stock: "back in stock"
      currentPutP = await putP(product, { stock: 4 });
      eq(currentPutP.json.notices[0].kind, 'product_restocked', 'restock event');
      await waitMail(text, /is back in stock/);
      await waitMail(content, /is back in stock/);
      for (let index = 0; index < 30 && (await waiting(product.id)) > 0; index++)
        await new Promise((resolve) => setTimeout(resolve, 300));
      eq(await waiting(product.id), 0, 'list emptied once they were told');

      // upcoming -> available with stock: "now available"
      const currentProduct = (await make('mail-up', { upcoming: true })).json.product;
      eq((await join(currentProduct.slug, text)).status, 201, 'joins');
      currentPutP = await putP(currentProduct, {});
      eq(currentPutP.json.notices[0].kind, 'product_available', 'available event');
      await waitMail(text, /is now available/);
      ok(
        JSON.stringify(
          (await mails()).find(
            (item) => /is now available/.test(item.subject) && item.to.includes(text),
          ).html,
        ).includes(`/product/${currentProduct.slug}`),
        'the email links to the product',
      );
      // a normal, in-stock product has no waiting list
      eq(
        (await join(currentProduct.slug, content)).status,
        404,
        'on sale and in stock: nothing to wait for',
      );

      // a sold-out product can be waited for too
      const object = (
        await make('mail-out', { variants: [{ size: 'Standard', color: 'Standard', stock: 0 }] })
      ).json.product;
      eq((await join(object.slug, text)).status, 201, 'joins a sold-out product');
      await putP(object, { stock: 3 });
      await waitMail(text, /Soon .* mail-out is back in stock/);

      // the email can be switched off: nobody is emailed and the list is kept
      const cfg = (await api.call('GET', '/admin/email')).json.config;
      const off = JSON.parse(JSON.stringify(cfg));
      off.templates.product_available.enabled = false;
      await api.call('PUT', '/admin/email', off);
      const tee = (await make('mail-off', { upcoming: true })).json.product;
      await join(tee.slug, text);
      currentPutP = await putP(tee, {});
      eq(currentPutP.json.notices[0].off, true, 'switched off');
      eq(await waiting(tee.id), 1, 'list kept');
      await api.call('PUT', '/admin/email', cfg);
      // ...and "Send email now" delivers once it is switched on again
      currentPutP = await api.call('POST', `/admin/products/${tee.id}/notify/send`);
      eq(currentPutP.status, 200, JSON.stringify(currentPutP.json));
      eq(currentPutP.json.notice.sending, 1, 'sent');
      await waitMail(text, /Soon .* mail-off is now available/);

      // an Excel import that makes a product available tells them too
      const med = (await make('mail-xl', { upcoming: true })).json.product;
      await join(med.slug, content);
      const imp = await api.call('POST', '/admin/import', {
        mode: 'add',
        sheets: {
          Products: [{ name: med.name, category: cat.name, price: 4500, stock: 6, upcoming: 'no' }],
        },
      });
      ok(imp.json.ok, JSON.stringify(imp.json).slice(0, 300));
      ok(
        (imp.json.notices || []).some((notice) => notice.kind === 'product_available'),
        `import announced it: ${JSON.stringify(imp.json.notices)}`,
      );
      await waitMail(content, /mail-xl is now available/);
    },
  );
  await step(page, 'the Excel import understands the coming soon columns', async () => {
    const bad = await api.call('POST', '/admin/import', {
      mode: 'add',
      sheets: {
        Products: [
          { name: `Soon ${RUN} xl-c`, category: cat.name, price: '', stock: 2, price_tba: 'yes' },
          {
            name: `Soon ${RUN} xl-d`,
            category: cat.name,
            price: 3100,
            stock: 2,
            upcoming: 'yes',
            launch_at: 'tomorrow-ish',
          },
        ],
      },
    });
    ok(bad.json.ok === false, 'bad rows are refused');
    const errs = JSON.stringify(bad.json.errors);
    ok(/price_tba only makes sense/.test(errs), `price_tba without upcoming explained: ${errs}`);
    ok(/launch_at must be a date/.test(errs), 'bad date explained');
    const good = await api.call('POST', '/admin/import', {
      mode: 'add',
      sheets: {
        Products: [
          {
            name: `Soon ${RUN} xl-a`,
            category: cat.name,
            price: 3000,
            stock: 2,
            upcoming: 'yes',
            launch_at: '2099-01-01',
          },
          {
            name: `Soon ${RUN} xl-b`,
            category: cat.name,
            price: '',
            stock: 2,
            upcoming: 'yes',
            price_tba: 'yes',
          },
        ],
      },
    });
    ok(good.json.ok, `import ok: ${JSON.stringify(good.json).slice(0, 300)}`);
    const { items } = (await list()).json;
    const value = items.find((item) => item.name.endsWith('xl-a'));
    const other = items.find((item) => item.name.endsWith('xl-b'));
    eq(value.upcoming, true, 'a upcoming');
    eq(value.price, 3000, 'a price');
    eq(value.launch_at, '2099-01-01T00:00:00.000Z', 'a date');
    eq(other.price_tba, true, 'b price hidden');
    eq(other.price, null, 'b no price');
    const keep = await api.call('POST', '/admin/import', {
      mode: 'add',
      sheets: {
        Products: [{ name: `Soon ${RUN} xl-a`, category: cat.name, price: 3000, stock: 2 }],
      },
    });
    ok(keep.json.ok, 'import without the columns');
    eq(
      (await list()).json.items.find((item) => item.name.endsWith('xl-a')).upcoming,
      true,
      'still upcoming',
    );
  });
  await step(page, 'upcoming products count towards the product limit', async () => {
    if (!STATE) return;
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
    const { used } = (await api.call('GET', '/admin/limits')).json.limits.products;
    sql(
      `DELETE FROM store_limits; INSERT INTO store_limits (id, max_products, max_categories, max_promotions, updated_at) VALUES (1, ${used}, 0, 0, '${new Date().toISOString()}');`,
    );
    eq((await make('over', { upcoming: true })).status, 403, 'refused at the limit');
    sql('DELETE FROM store_limits;');
  });
  await step(page, 'the notify form is limited per network address', async () => {
    if (!STATE) return;
    resetTries();
    const { slug } = (await list()).json.items.find((item) => item.upcoming);
    let last = 0;
    const currentShopperToken = await shopperToken(`flood.${RUN}@example.com`);
    for (let index = 0; index < 12; index++)
      last = (
        await api.call(
          'POST',
          `/products/${slug}/notify`,
          {},
          { auth: false, headers: { authorization: `Bearer ${currentShopperToken}` } },
        )
      ).status;
    eq(last, 429, 'the 11th and later tries are refused');
    resetTries();
  });
  await step(
    page,
    'the shop shows a Coming soon label and a notify form instead of Add to cart',
    async () => {
      await go(page, `/shop?q=${encodeURIComponent(`Soon ${RUN}`)}&availability=upcoming`);
      await page.locator('.pcard, .prow').first().waitFor();
      await page
        .getByText(/Coming (soon|\d)/)
        .first()
        .waitFor({ timeout: 8000 });
      const xlb = (await list()).json.items.find((item) => item.name.endsWith('xl-b'));
      await go(page, `/product/${xlb.slug}`);
      await page.getByText('Price to be announced').first().waitFor({ timeout: 8000 });
      eq(await page.getByRole('button', { name: 'Add to cart' }).count(), 0, 'no Add to cart');
      eq(
        await page.getByRole('button', { name: 'Notify me' }).count(),
        0,
        'signed-out visitors cannot notify',
      );
      await page.getByRole('link', { name: 'Sign in to get notified' }).click();
      const ui = `ui.${RUN}@example.com`;
      await shopperToken(ui);
      await page.locator('input[type=email]').fill(ui);
      await page.locator('input[type=password]').fill('Passw0rd!x');
      await page.keyboard.press('Enter');
      await page.waitForURL((url) => url.pathname.startsWith('/product/'), { timeout: 10000 });
      await page.getByRole('button', { name: 'Notify me' }).click();
      await page.getByText(/We will email/).waitFor({ timeout: 8000 });
    },
  );
  await step(
    page,
    'on a phone the All / Available now / Coming soon tabs fit one tidy row',
    async () => {
      const ctx = await page
        .context()
        .browser()
        .newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        });
      const phone = await ctx.newPage();
      try {
        await go(phone, '/shop');
        const tabs = phone.locator('.avail-switch .segmented button');
        await tabs.first().waitFor();
        eq(await tabs.count(), 3, 'three tabs');
        const box = await phone.locator('.avail-switch .segmented').boundingBox();
        ok(box.width <= 390 && box.height <= 52, `one slim row (${box.width}x${box.height})`);
        ok(
          await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          'the page does not scroll sideways',
        );
        await phone.getByRole('button', { name: 'Coming soon' }).click();
        await phone.waitForURL(/availability=upcoming/);
        eq(
          await phone.getByRole('button', { name: 'Coming soon' }).getAttribute('aria-pressed'),
          'true',
          'the chosen tab is marked',
        );
        if (process.env.E2E_SHOTS)
          await phone.screenshot({
            path: `${process.env.E2E_SHOTS}/shop-availability-tabs-phone.png`,
          });
      } finally {
        await ctx.close();
      }
    },
  );
  await step(page, 'the admin form shows the coming soon settings and keeps them', async () => {
    await adminLogin(page);
    const xla = (
      await api.call('GET', `/admin/products?q=${encodeURIComponent(`Soon ${RUN} xl-a`)}`)
    ).json.items[0];
    await go(page, `/admin/products/${xla.id}`);
    await page.getByText('This product is coming soon').first().waitFor({ timeout: 8000 });
    eq(
      await page
        .getByRole('switch', { name: 'This product is coming soon' })
        .getAttribute('aria-checked'),
      'true',
      'switch is on',
    );
    await page.locator('.segmented button', { hasText: 'Price to be announced' }).click();
    await page.getByText('The price stays hidden').waitFor();
    await page.getByRole('button', { name: 'Save product' }).click();
    await toastSeen(page, 'Product saved');
    const saved = (await api.call('GET', `/admin/products/${xla.id}`)).json.product;
    eq(saved.launch.price_tba, 1, 'saved as price to be announced');
    eq(saved.price, 0, 'no price stored');
    await go(page, '/admin/products');
    await page.getByPlaceholder('Search by product name…').fill(`Soon ${RUN} xl-a`);
    await page
      .getByText(/Coming (soon|\d)/)
      .first()
      .waitFor({ timeout: 8000 });
  });
});
