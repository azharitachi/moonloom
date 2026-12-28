import { execFileSync } from 'node:child_process';
import {
  RUN,
  adminLogin,
  api,
  eq,
  go,
  ok,
  section,
  shopperLogin,
  shopperToken,
  step,
} from '../harness.mjs';

section('price-on-request', async (page) => {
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
  await page.addInitScript(() => localStorage.setItem('ml_cart_open', '0')); // the cart is docked open on a wide screen: keep it out of the way
  const stamp = new Date().toISOString();
  const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
  const make = (suffix, extra) =>
    api.call('POST', '/admin/products', {
      category_id: cat.id,
      name: `Ask ${RUN} ${suffix}`,
      is_active: true,
      ...extra,
    });
  const pub = (slug) => api.call('GET', `/products/${slug}`, null, { auth: false });
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/contact-for-price-${name}.png` });
  };
  let whole;
  let mixed;

  await step(page, 'a product can be saved with no price, as "contact for price"', async () => {
    const created = await make('ring', {
      price_on_request: true,
      price: '',
      variants: [{ size: 'Standard', color: 'Standard', stock: 0 }],
    });
    eq(created.status, 201, 'created without a price');
    whole = created.json.product;
    ok(whole.price_on_request === true && Number(whole.price) === 0, 'saved as on request');
    const refused = await make('noprice', { price: '', variants: [{ stock: 1 }] });
    eq(refused.status, 400, 'a normal product still needs a price');
  });

  await step(page, 'shoppers get no price, and the product is not "sold out"', async () => {
    const detail = (await pub(whole.slug)).json.product;
    eq(detail.price, null, 'no price');
    eq(detail.price_on_request, true, 'flagged');
    ok(
      detail.variants.every((item) => item.price === null),
      'no variant price',
    );
    const found = (
      await api.call('GET', `/products?limit=24&q=${encodeURIComponent(`Ask ${RUN}`)}`, null, {
        auth: false,
      })
    ).json.items.find((item) => item.slug === whole.slug);
    ok(found && found.price === null && found.price_on_request, 'the card has no price');
  });

  await step(page, 'it cannot be ordered, even when the browser sends it', async () => {
    const variantId = whole.variants[0].id;
    const response = await api.call(
      'POST',
      '/orders',
      {
        customer: { name: 'Asker', email: `ask.${RUN}@example.com`, phone: '03001230000' },
        shipping: { address: '1 Road', city: 'Lahore' },
        paymentMethod: 'cod',
        items: [{ variantId, qty: 1 }],
      },
      { auth: false },
    );
    eq(response.status, 400, 'refused');
    ok(/contact the store/i.test(response.json?.error || ''), `says why: ${response.json?.error}`);
  });

  await step(page, 'one variant can be on request while the others are priced', async () => {
    const created = await make('mixed', {
      price: 500,
      variants: [
        { size: 'S', color: 'Standard', stock: 5 },
        { size: 'XL', color: 'Standard', stock: 0, price_on_request: true },
      ],
    });
    eq(created.status, 201, 'created');
    mixed = created.json.product;
    const detail = (await pub(mixed.slug)).json.product;
    eq(detail.price, 500, 'the product keeps its price');
    eq(detail.price_on_request, false, 'not the whole product');
    const xl = detail.variants.find((item) => item.size === 'XL');
    ok(xl.price === null && xl.price_on_request, 'XL has no price');
    const small = detail.variants.find((item) => item.size === 'S');
    eq(small.price_on_request, false, 'S is priced');
  });

  await step(
    page,
    'the shop shows "Contact for price" and the page offers ways to ask',
    async () => {
      sql(
        `DELETE FROM store_inbox; INSERT INTO store_inbox (id, enabled, retention_days, updated_at) VALUES (1, 1, 30, '${stamp}');`,
      );
      // a settings change bumps the data version, so the shop notices the messages switch
      eq(
        (await api.call('PUT', '/admin/settings', { whatsapp: '923001234567' })).status,
        200,
        'whatsapp number saved',
      );
      await go(page, `/shop?q=${encodeURIComponent(`Ask ${RUN} ring`)}`);
      const card = page.locator('a', { has: page.getByTestId('price-ask') }).first();
      await card.getByTestId('price-ask').waitFor();
      ok(!(await card.textContent()).includes('Sold out'), 'not marked sold out');
      await shot('shop-card');
      await card.click();
      await page.getByTestId('contact-for-price').waitFor();
      ok((await page.getByText('Add to cart').count()) === 0, 'there is no Add to cart');
      const link = await page.getByTestId('ask-whatsapp').getAttribute('href');
      ok(
        link.includes('wa.me/923001234567') && link.includes(encodeURIComponent(`Ask ${RUN} ring`)),
        'WhatsApp opens with the product named',
      );
      await page.getByTestId('ask-message').waitFor();
      await shot('product-page');
      const wide = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await page.getByTestId('contact-for-price').waitFor();
      await shot('product-page-phone');
      await page.setViewportSize(wide);
    },
  );

  await step(
    page,
    'on a product with some options on request, only those options ask',
    async () => {
      await go(page, `/product/${mixed.slug}`);
      await page.getByText('From').first().waitFor();
      ok((await page.getByTestId('contact-for-price').count()) === 0, 'no contact box yet');
      await page.getByRole('button', { name: 'XL' }).click();
      await page.getByTestId('contact-for-price').waitFor();
      await shot('variant-xl');
      ok((await page.getByText('Add to cart').count()) === 0, 'XL cannot be added');
      await page.getByRole('button', { name: 'S', exact: true }).click();
      await page.getByRole('button', { name: 'Add to cart' }).first().waitFor();
      ok((await page.getByTestId('contact-for-price').count()) === 0, 'S is bought as usual');
    },
  );

  await step(page, 'a shopper can send a message about the price', async () => {
    const email = `askme.${RUN}@example.com`;
    await shopperToken(email);
    await shopperLogin(page, { email, password: 'Passw0rd!x' });
    await go(page, `/product/${whole.slug}`);
    await page.getByTestId('ask-message').click();
    await page.getByTestId('ask-body').fill('Is it 22 carat?');
    if (process.env.E2E_SHOTS) {
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/contact-for-price-message.png` });
    }
    await page.getByTestId('ask-send').click();
    await page.getByText('Message sent').first().waitFor();
    await adminLogin(page);
    await go(page, '/admin/inbox');
    await page.getByText(`Price of Ask ${RUN} ring`).first().waitFor();
  });

  await step(
    page,
    'the admin sees "Contact for price" in the list and can turn it off again',
    async () => {
      await go(page, `/admin/products?q=${encodeURIComponent(`Ask ${RUN} ring`)}`);
      await page.getByText('Contact for price').first().waitFor();
      await shot('admin-list');
      await go(page, `/admin/products/${whole.id}`);
      await page.getByText('Ask customers to contact you for the price').waitFor();
      await shot('admin-form');
      await go(page, `/admin/products/${mixed.id}`);
      await page.getByTestId('variant-ask').first().waitFor();
      await page.getByTestId('variant-ask').first().scrollIntoViewIfNeeded();
      await shot('admin-variants');
      await go(page, `/admin/products?q=${encodeURIComponent(`Ask ${RUN} ring`)}`);
      const back = await api.call('PUT', `/admin/products/${whole.id}`, {
        ...whole,
        price_on_request: false,
        price: 1200,
        variants: whole.variants,
      });
      eq(back.status, 200, 'priced again');
      const detail = (await pub(whole.slug)).json.product;
      eq(detail.price, 1200, 'shoppers see the price');
      eq(detail.price_on_request, false, 'no longer on request');
    },
  );

  await step(page, 'clean up', async () => {
    for (const product of [whole, mixed]) await api.call('DELETE', `/admin/products/${product.id}`);
    sql('DELETE FROM store_inbox;');
    await api.call('PUT', '/admin/settings', { whatsapp: '' });
  });
});
