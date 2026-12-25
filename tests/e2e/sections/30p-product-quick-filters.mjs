import { RUN, adminLogin, api, eq, go, ok, section, step } from '../harness.mjs';

// Quick filters above the product list, like the ones on Customers.
section('product-filters', async (page) => {
  await adminLogin(page);
  const cat =
    (await api.call('GET', '/admin/categories?limit=5')).json.items[0] ||
    (await api.call('POST', '/admin/categories', { name: `QF cat ${RUN}` })).json.category;
  const make = async (tag, extra, stock) =>
    (
      await api.call('POST', '/admin/products', {
        category_id: cat.id,
        name: `QF ${RUN} ${tag}`,
        price: 1000,
        is_active: true,
        variants: [{ size: 'Standard', color: 'Standard', stock, price: '' }],
        ...extra,
      })
    ).json.product;
  const made = {
    plain: await make('plain', {}, 20),
    hidden: await make('hidden', { is_active: false }, 20),
    out: await make('out', {}, 0),
    low: await make('low', {}, 2),
    sale: await make('sale', { compare_at_price: 1500 }, 20),
    star: await make('star', { is_featured: true }, 20),
  };
  const names = async (quick) =>
    (
      await api.call(
        'GET',
        `/admin/products?q=${encodeURIComponent(`QF ${RUN}`)}&quick=${quick}&limit=50`,
      )
    ).json.items.map((item) => item.name.replace(`QF ${RUN} `, ''));
  const same = (value, other, msg) => eq([...value].sort().join(), [...other].sort().join(), msg);

  await step(page, 'each quick filter returns the right products (server side)', async () => {
    same(await names(''), ['plain', 'hidden', 'out', 'low', 'sale', 'star'], 'all');
    same(await names('hidden'), ['hidden'], 'hidden');
    same(await names('visible'), ['plain', 'out', 'low', 'sale', 'star'], 'visible');
    same(await names('out'), ['out'], 'out of stock');
    same(await names('low'), ['low'], 'low stock');
    same(await names('sale'), ['sale'], 'on sale');
    same(await names('featured'), ['star'], 'recommended');
    same(
      await names('nonsense'),
      ['plain', 'hidden', 'out', 'low', 'sale', 'star'],
      'unknown filter is ignored',
    );
  });

  await step(
    page,
    'the chips on the products page filter the list and combine with search',
    async () => {
      await go(page, '/admin/products');
      const chip = (number) =>
        page.locator('.chip', { hasText: new RegExp(`^${number}$`) }).first();
      for (const item of [
        'All',
        'Visible',
        'Hidden',
        'Out of stock',
        'Low stock',
        'On sale',
        'Recommended',
      ])
        await chip(item).waitFor();
      await page.getByPlaceholder('Search by product name…').fill(`QF ${RUN}`);
      await page.getByText(/6 products matching/).waitFor();
      await chip('Out of stock').click();
      await page.getByText(/1 product matching/).waitFor();
      ok(await page.getByText(`QF ${RUN} out`).first().isVisible(), 'out-of-stock product listed');
      ok(
        !(await page.getByText(`QF ${RUN} plain`).count()),
        'in-stock product hidden by the filter',
      );
      await chip('Hidden').click();
      await page.getByText(`QF ${RUN} hidden`).first().waitFor();
      await chip('On sale').click();
      await page.getByText(`QF ${RUN} sale`).first().waitFor();
      await chip('All').click();
      await page.getByText(/6 products matching/).waitFor();
    },
  );

  await step(page, 'a search and filter with no match say so', async () => {
    await page.getByPlaceholder('Search by product name…').fill(`QF ${RUN} plain`);
    await page
      .locator('.chip', { hasText: /^Hidden$/ })
      .first()
      .click();
    await page.getByText(/Nothing matches/).waitFor();
  });

  for (const item of Object.values(made)) await api.call('DELETE', `/admin/products/${item.id}`);
});
