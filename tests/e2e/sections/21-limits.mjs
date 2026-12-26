import { execFileSync } from 'node:child_process';
import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

section('limits', async (page) => {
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
  const setLimits = (item, entry, data) =>
    sql(
      `DELETE FROM store_limits; INSERT INTO store_limits (id, max_products, max_categories, max_promotions, updated_at) VALUES (1, ${item}, ${entry}, ${data}, '${new Date().toISOString()}');`,
    );
  const snap = async () => (await api.call('GET', '/admin/limits')).json.limits;
  const cat = (await api.call('GET', '/admin/categories?limit=5')).json.items[0];
  const newProduct = (number) =>
    api.call('POST', '/admin/products', {
      category_id: cat.id,
      name: `Limit product ${RUN} ${number}`,
      price: 1500,
      is_active: true,
      variants: [{ size: 'Standard', color: 'Standard', stock: 3 }],
    });
  let start;

  await step(
    page,
    'with no limit set the store is unlimited, and the admin can see its usage',
    async () => {
      sql('DELETE FROM store_limits;');
      start = await snap();
      eq(start.products.limit, 0, 'no product limit');
      ok(start.products.used > 0, 'usage is counted');
      const product = await newProduct('free');
      eq(product.status, 201, `unlimited store adds a product: ${JSON.stringify(product.json)}`);
      start = await snap();
    },
  );
  await step(page, 'products: adding stops at the limit, over the API too', async () => {
    setLimits(start.products.used + 2, 0, 0);
    eq((await newProduct('a')).status, 201, 'first product under the limit');
    eq((await newProduct('b')).status, 201, 'second product reaches the limit');
    const over = await newProduct('c');
    eq(over.status, 403, 'third is refused');
    eq(over.json.details?.code, 'limit_reached', 'error code');
    eq(over.json.details?.kind, 'products', 'kind');
    ok(/plan allows up to/.test(over.json.error), 'plain explanation');
    eq((await snap()).products.used, start.products.used + 2, 'nothing was added');
  });
  await step(page, 'categories and promotions have limits too', async () => {
    const { used } = (await snap()).categories;
    const currentUsed = (await snap()).promotions.used;
    setLimits(0, used + 1, currentUsed + 1);
    eq(
      (await api.call('POST', '/admin/categories', { name: `Limit cat ${RUN} 1` })).status,
      201,
      'one category fits',
    );
    const oc = await api.call('POST', '/admin/categories', { name: `Limit cat ${RUN} 2` });
    eq(oc.status, 403, 'second category refused');
    eq(oc.json.details?.kind, 'categories', 'kind');
    const promo = (number) =>
      api.call('POST', '/admin/discounts', {
        kind: 'order',
        name: `Limit promo ${RUN} ${number}`,
        type: 'percent',
        value: 5,
        code: `LIM${RUN.toString().slice(-4)}${number}`,
        is_active: true,
      });
    eq((await promo('A')).status, 201, 'one promotion fits');
    const op = await promo('B');
    eq(op.status, 403, 'second promotion refused');
    eq(op.json.details?.kind, 'promotions', 'kind');
    const upd = await api.call('PUT', `/admin/categories/${cat.id}`, {
      name: cat.name,
      is_active: 1,
    });
    ok(upd.status < 300, 'editing what exists is never blocked');
  });
  await step(page, 'the screens show the limit and stop offering "Add"', async () => {
    const currentSnap = await snap();
    setLimits(currentSnap.products.used, currentSnap.categories.used, currentSnap.promotions.used);
    await adminLogin(page);
    await go(page, '/admin/products');
    await page
      .getByText(/reached the products your plan allows/)
      .first()
      .waitFor({ timeout: 8000 });
    ok(
      await page.getByRole('button', { name: /Add product/ }).isDisabled(),
      'Add product is disabled',
    );
    await go(page, '/admin/categories');
    await page
      .getByText(/reached the categories your plan allows/)
      .first()
      .waitFor({ timeout: 8000 });
    await go(page, '/admin/promotions');
    await page
      .getByText(/reached the promotions your plan allows/)
      .first()
      .waitFor({ timeout: 8000 });
  });
  await step(page, 'the Excel import cannot go over the limit either', async () => {
    setLimits(10, 5, 0);
    await go(page, '/admin/import');
    await page.locator('input[type=file]').setInputFiles('web/public/sample-store.xlsx');
    await page.getByText('Replace catalogue').click();
    await page.getByRole('button', { name: 'Check file' }).click();
    await page
      .getByText(/plan allows up to 10 products/)
      .first()
      .waitFor({ timeout: 20000 });
    ok(
      await page.getByRole('button', { name: 'Import now' }).isDisabled(),
      'Import now stays locked',
    );
    // the same check on the server for a hand-made request
    const before = await snap();
    const response = await api.call('POST', '/admin/import', {
      mode: 'replace',
      sheets: {
        Categories: [
          { name: 'A' },
          { name: 'B' },
          { name: 'C' },
          { name: 'D' },
          { name: 'E' },
          { name: 'F' },
          { name: 'G' },
        ],
        Products: [{ name: 'Only one', category: 'A', price: 100 }],
      },
    });
    ok(
      response.json.ok === false &&
        JSON.stringify(response.json.errors).includes('plan allows up to 5 categories'),
      `import over the category limit is refused: ${JSON.stringify(response.json).slice(0, 300)}`,
    );
    eq((await snap()).products.used, before.products.used, 'nothing was changed');
  });
  await step(page, 'an admin login cannot raise or remove the limits', async () => {
    const before = await snap();
    for (const [match, path, body] of [
      ['PUT', '/admin/limits', { products: 0 }],
      ['POST', '/admin/limits', { products: 0 }],
      ['DELETE', '/admin/limits'],
      ['PUT', '/admin/settings', { max_products: 0, limits: { products: 0 } }],
    ])
      await api.call(match, path, body);
    const after = await snap();
    eq(after.products.limit, before.products.limit, 'products limit unchanged');
    eq(after.categories.limit, before.categories.limit, 'categories limit unchanged');
    ok(after.products.limit > 0, 'still limited');
  });
  await step(page, 'a plan can limit the variants of one product', async () => {
    sql(
      `DELETE FROM store_limits; INSERT INTO store_limits (id, max_products, max_categories, max_promotions, max_variants, updated_at) VALUES (1, 0, 0, 0, 3, '2026-01-01T00:00:00.000Z');`,
    );
    const withVariants = (count) =>
      api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `Variant limit ${RUN} ${count}`,
        price: 1500,
        is_active: true,
        variants: Array.from({ length: count }, (_, index) => ({
          size: `S${index}`,
          color: 'Standard',
          stock: 1,
        })),
      });
    eq((await withVariants(3)).status, 201, 'three variants fit');
    const over = await withVariants(4);
    eq(over.status, 400, 'four do not');
    ok(
      String(over.json.error).includes('up to 3 variants'),
      `the message says why: ${over.json.error}`,
    );
  });
  sql('DELETE FROM store_limits;'); // the other sections run without limits
});
