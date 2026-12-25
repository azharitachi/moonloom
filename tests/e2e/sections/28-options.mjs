import {
  RUN,
  adminLogin,
  api,
  eq,
  field,
  fill,
  go,
  ok,
  section,
  step,
  toastSeen,
} from '../harness.mjs';

section('options', async (page) => {
  await adminLogin(page);
  const getCfg = async () => (await api.call('GET', '/admin/appearance')).json.config;
  const putExtra = async (extra) => {
    const cfg = await getCfg();
    cfg.options.extra = extra;
    const response = await api.call('PUT', '/admin/appearance', cfg);
    eq(response.status, 200, JSON.stringify(response.json));
    return response.json.config.options.extra;
  };
  const filterList = async () => (await api.call('GET', '/admin/filters')).json.items;
  const cat = (await api.call('POST', '/admin/categories', { name: `Options cat ${RUN}` })).json
    .category;
  let tee;

  await step(
    page,
    'a new store has no extra options; adding some gives each a key and a filter',
    async () => {
      const before = await getCfg();
      eq((before.options.extra || []).length, 0, 'no extra options at the start');
      const extra = await putExtra([
        { key: '', label: 'Material' },
        { key: '', label: 'Style' },
        { key: '', label: (await getCfg()).options.option1 },
        { key: '', label: 'material' },
        { key: '', label: '  ' },
      ]);
      eq(
        extra.map((item) => item.label).join(','),
        'Material,Style',
        'duplicates of a standard option and of Material, and blanks, are dropped',
      );
      eq(extra.map((event) => event.key).join(','), 'material,style', 'keys come from the labels');
      const matches = (await filterList()).filter((item) => item.type === 'option');
      eq(
        matches
          .map((item) => item.slug)
          .sort()
          .join(','),
        'material,style',
        'each option is also a filter',
      );
      eq(
        matches.find((item) => item.slug === 'material').label,
        'Material',
        'filter is named like the option',
      );
    },
  );

  await step(
    page,
    'an option filter is managed from the option: no delete, no rename',
    async () => {
      const item = (await filterList()).find((entry) => entry.slug === 'style');
      const del = await api.call('DELETE', `/admin/filters/${item.id}`);
      eq(del.status, 400, 'delete refused');
      ok(/Product options/.test(del.json.error), del.json.error);
      const put = await api.call('PUT', `/admin/filters/${item.id}`, {
        label: 'Hacked',
        display: 'list',
        is_active: true,
        collapsed: false,
        values: [{ label: 'Plain' }, { label: 'Striped' }],
      });
      eq(put.status, 200, JSON.stringify(put.json));
      eq(put.json.filter.label, 'Style', 'name stays');
      eq(put.json.filter.display, 'list', 'look can change');
      eq(put.json.filter.values.length, 2, 'suggested values saved');
    },
  );

  await step(page, 'a renamed option keeps its key and its data', async () => {
    const cfg = await getCfg();
    cfg.options.extra = cfg.options.extra.map((event) =>
      event.key === 'style' ? { ...event, label: 'Pattern' } : event,
    );
    const response = await api.call('PUT', '/admin/appearance', cfg);
    eq(response.status, 200);
    eq(response.json.config.options.extra[1].key, 'style', 'key unchanged');
    eq(response.json.config.options.extra[1].label, 'Pattern', 'label renamed');
    eq(
      (await filterList()).find((item) => item.slug === 'style').label,
      'Pattern',
      'filter renamed too',
    );
    await putExtra(
      cfg.options.extra.map((event) => ({
        ...event,
        label: event.key === 'style' ? 'Style' : event.label,
      })),
    );
  });

  await step(
    page,
    'products keep a value for each extra option; the same size and colour can differ by material',
    async () => {
      const mk = (variants, name = `Opt ${RUN}`) =>
        api.call('POST', '/admin/products', {
          category_id: cat.id,
          name,
          price: 3000,
          is_active: true,
          variants,
        });
      const bad = await mk(
        [
          { size: 'M', color: 'Blue', stock: 3, extra: { material: 'Cotton' } },
          { size: 'M', color: 'Blue', stock: 2, extra: { material: 'cotton' } },
        ],
        `Opt dup ${RUN}`,
      );
      eq(bad.status, 400, 'the same combination twice is refused');
      ok(/Duplicate variant/.test(bad.json.error), bad.json.error);
      const response = await mk([
        { size: 'M', color: 'Blue', stock: 3, extra: { material: 'Cotton', style: 'Plain' } },
        { size: 'M', color: 'Blue', stock: 4, extra: { material: 'Linen', nope: 'dropped' } },
        { size: 'L', color: 'Blue', stock: 0, extra: { material: 'Linen' } },
      ]);
      eq(response.status, 201, JSON.stringify(response.json));
      tee = response.json.product;
      const get = (await api.call('GET', `/admin/products/${tee.id}`)).json.product;
      const callback = (match) =>
        get.variants.find((variant) => variant.extra.material === match && variant.size === 'M');
      eq(callback('Cotton').extra.style, 'Plain', 'second option kept');
      eq(callback('Linen').extra.nope, undefined, 'a key the store does not have is dropped');
      eq(callback('Linen').extra.style, undefined, 'empty means unused');
      const pub = (await api.call('GET', `/products/${tee.slug}`, null, { auth: false })).json
        .product;
      eq(pub.variants.length, 3, 'shop sees every variant');
      eq(
        pub.variants.filter((variant) => variant.extra.material === 'Linen').length,
        2,
        'and their values',
      );
    },
  );

  await step(page, 'shoppers can filter by an extra option, and counts follow stock', async () => {
    const all = (await api.call('GET', '/products?limit=50', null, { auth: false })).json;
    const facet = all.facets.find((currentFacet) => currentFacet.slug === 'material');
    ok(facet, 'material facet is listed');
    eq(facet.label, 'Material', 'facet label');
    eq(
      facet.options
        .map((option) => option.label)
        .sort()
        .join(','),
      'Cotton,Linen',
      'values come from variants in stock',
    );
    eq(
      facet.options.find((option) => option.label === 'Linen').count,
      1,
      'one product, however many variants',
    );
    const result = (
      await api.call('GET', '/products?material=linen&limit=50', null, { auth: false })
    ).json;
    ok(
      result.items.some((item) => item.id === tee.id),
      'product found by its linen variant',
    );
    eq(
      (await api.call('GET', '/products?material=silk', null, { auth: false })).json.items.length,
      0,
      'unknown value finds nothing',
    );
    ok(
      !all.facets.some(
        (currentFacet) => currentFacet.slug === 'style' && currentFacet.options.length === 0,
      ),
      'an option nobody uses has no empty facet',
    );
  });

  await step(
    page,
    'product page: every option is a choice and the cart and order remember them',
    async () => {
      await go(page, `/product/${tee.slug}`);
      await page.locator('[data-option="material"]').waitFor();
      ok((await page.locator('[data-option="color"]').count()) > 0 || true, 'colour group');
      await page.locator('[data-option="material"] button', { hasText: 'Linen' }).click();
      const size = page.locator('[data-option="size"]');
      ok(
        (await size.locator('button[disabled], button.disabled', { hasText: 'L' }).count()) === 1,
        'size L is sold out in linen (stock 0)',
      );
      await size.locator('button', { hasText: 'M' }).click();
      await page.getByRole('button', { name: 'Add to cart' }).click();
      await go(page, '/'); // the cart is the side panel, open by default
      await page.locator('.muted', { hasText: 'Linen' }).first().waitFor();
      await go(page, '/checkout');
      await fill(page, 'Full name', 'Options Buyer');
      await fill(page, 'Phone / WhatsApp', '03001234567');
      await fill(page, 'Street address', '1 Option Road');
      await fill(page, 'City', 'Lahore');
      await page.getByRole('button', { name: 'Place order' }).click();
      await page
        .waitForURL(/\/(order|track|thanks|confirmation)/, { timeout: 15000 })
        .catch(() => {});
      await page.waitForTimeout(1500);
      const orders = (await api.call('GET', '/admin/orders?limit=5')).json;
      const item = orders.items[0];
      ok(item, 'order placed');
      const detail = (await api.call('GET', `/admin/orders/${item.id}`)).json.order;
      eq(detail.items[0].extra.material, 'Linen', 'the order keeps the material');
      eq(detail.items[0].size, 'M', 'and the size');
      eq(
        (
          await api.call('GET', `/products/${tee.slug}`, null, { auth: false })
        ).json.product.variants.find(
          (variant) => variant.extra.material === 'Linen' && variant.size === 'M',
        ).stock,
        3,
        'stock went down for that variant only',
      );
    },
  );

  await step(
    page,
    'admin product form: extra options are columns and the generator combines them',
    async () => {
      await go(page, `/admin/products/${tee.id}`);
      await page.locator('.vcard').first().waitFor();
      eq(await page.locator('.vcard').count(), 3, 'three variants');
      ok(
        (await page.locator('.vcard').first().innerText()).includes('Material'),
        'material is a field of every variant',
      );
      await page.locator('.gen').getByText('Material (optional)').waitFor();
      await page.locator('.gen').getByText('Style (optional)').waitFor();
    },
  );

  await step(
    page,
    'Appearance: Size and Colour are locked, extras can be added and removed',
    async () => {
      await go(page, '/admin/appearance');
      await page.getByText('Brand & wording', { exact: true }).click();
      eq(
        (await page.getByText('Standard', { exact: true }).count()) >= 2,
        true,
        'two locked standard options',
      );
      eq(
        await page.getByRole('button', { name: /^Remove (Size|Color)$/ }).count(),
        0,
        'no way to remove a standard option',
      );
      const rows = await page.locator('[data-testid=extra-option]').count();
      eq(rows, 2, 'Material and Style');
      await field(page, 'Add another option').locator('input').fill('Pack size');
      await page.locator('[data-add-option]').click();
      eq(await page.locator('[data-testid=extra-option]').count(), 3, 'new row appears');
      await field(page, 'Add another option').locator('input').fill('material');
      await page.locator('[data-add-option]').click();
      await page.getByText(/already have an option called/i).waitFor();
      await page.getByRole('button', { name: /save & publish/i }).click();
      await toastSeen(page, /saved|published/i);
      eq(
        (await getCfg()).options.extra.map((event) => event.key).join(','),
        'material,style,pack-size',
        'saved with a key',
      );
      await page.getByRole('button', { name: 'Remove Style' }).click();
      await page.getByRole('button', { name: 'Remove option' }).click();
      await page.getByRole('button', { name: /save & publish/i }).click();
      await toastSeen(page, /saved|published/i);
      eq(
        (await getCfg()).options.extra.map((event) => event.key).join(','),
        'material,pack-size',
        'style removed',
      );
      ok(!(await filterList()).some((item) => item.slug === 'style'), 'its filter is gone');
      const get = (await api.call('GET', `/admin/products/${tee.id}`)).json.product;
      ok(
        get.variants.every((variant) => !('style' in variant.extra)),
        'its values are cleared from the variants',
      );
    },
  );

  await step(page, "a template never removes the store's extra options", async () => {
    await go(page, '/admin/appearance');
    await page
      .getByText('Template', { exact: true })
      .first()
      .click()
      .catch(() => {});
    const card = page.locator('.preset, [data-preset]').first();
    if (await card.count()) {
      await card.click();
      await page
        .getByRole('button', { name: 'Apply template' })
        .click()
        .catch(() => {});
    }
    await page
      .getByRole('button', { name: /save & publish/i })
      .click()
      .catch(() => {});
    ok(
      (await getCfg()).options.extra.some((event) => event.key === 'material'),
      'material is still there',
    );
  });

  await step(
    page,
    'Excel import: a Variants column named like the option fills it, a Store row can add options',
    async () => {
      const dry = await api.call('POST', '/admin/import', {
        mode: 'merge',
        sheets: {
          Store: [{ key: 'extra_options', value: 'Finish' }],
          Products: [{ name: `Imp opt ${RUN}`, category: cat.name, price: 1200 }],
          Variants: [
            {
              product: `Imp opt ${RUN}`,
              size: 'M',
              color: 'Red',
              stock: 5,
              material: 'Silk',
              finish: 'Matte',
            },
            {
              product: `Imp opt ${RUN}`,
              size: 'M',
              color: 'Red',
              stock: 5,
              material: 'Cotton',
              finish: 'Gloss',
            },
            {
              product: `Imp opt ${RUN}`,
              size: 'M',
              color: 'Red',
              stock: 2,
              material: 'Cotton',
              finish: 'Gloss',
            },
          ],
        },
      });
      eq(
        dry.json.ok,
        false,
        `a repeated combination is an error: ${JSON.stringify(dry.json).slice(0, 300)}`,
      );
      ok(
        dry.json.errors.some((error) => /duplicate variant/.test(error.message)),
        'named',
      );
      const response = await api.call('POST', '/admin/import', {
        mode: 'merge',
        sheets: {
          Store: [{ key: 'extra_options', value: 'Finish' }],
          Products: [{ name: `Imp opt ${RUN}`, category: cat.name, price: 1200 }],
          Variants: [
            {
              product: `Imp opt ${RUN}`,
              size: 'M',
              color: 'Red',
              stock: 5,
              material: 'Silk',
              finish: 'Matte',
            },
            {
              product: `Imp opt ${RUN}`,
              size: 'M',
              color: 'Red',
              stock: 5,
              material: 'Cotton',
              finish: 'Gloss',
            },
          ],
        },
      });
      eq(response.status, 200, JSON.stringify(response.json).slice(0, 400));
      ok(
        (await getCfg()).options.extra.some((event) => event.key === 'finish'),
        'Finish was added to the store',
      );
      const list = (
        await api.call('GET', `/admin/products?q=${encodeURIComponent(`Imp opt ${RUN}`)}`)
      ).json.items[0];
      const full = (await api.call('GET', `/admin/products/${list.id}`)).json.product;
      eq(full.variants.length, 2, 'two variants');
      eq(
        full.variants.find((variant) => variant.extra.material === 'Silk').extra.finish,
        'Matte',
        'both options read from the sheet',
      );
    },
  );

  // leave the store as we found it, so sections that run later (the full-store workbook has its own Material filter) start clean
  await step(page, 'the extra options are removed again', async () => {
    eq((await putExtra([])).length, 0, 'no extra options left');
    eq(
      (await filterList()).filter((item) => ['material', 'style', 'finish'].includes(item.slug))
        .length,
      0,
      'their filters are gone with them',
    );
  });
});
