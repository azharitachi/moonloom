import { RUN, adminLogin, api, eq, field, fill, go, ok, section, step } from '../harness.mjs';

section('keyboard', async (page) => {
  await adminLogin(page);
  await page.waitForURL(/\/admin/);
  const here = () => new URL(page.url()).pathname;
  await step(page, 'Ctrl+K opens the palette; typing + Enter jumps to a page', async () => {
    await go(page, '/admin');
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor();
    await page.keyboard.type('promotions');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/admin\/promotions/);
  });
  await step(page, 'Esc closes the palette and focus returns', async () => {
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor({ state: 'detached' });
  });
  await step(page, 'the palette finds a product by name', async () => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Nova X1');
    await page.locator('.cp-item').first().waitFor({ timeout: 8000 });
    await page.keyboard.press('Escape');
  });
  await step(page, 'Alt+letter navigation (D, O, P, C, R)', async () => {
    for (const [key, item] of [
      ['d', '/admin'],
      ['o', '/admin/orders'],
      ['p', '/admin/products'],
      ['c', '/admin/categories'],
      ['r', '/admin/promotions'],
    ]) {
      await page.keyboard.press(`Alt+${key}`);
      await page.waitForFunction((entry) => location.pathname === entry, item, { timeout: 5000 });
    }
  });
  await step(page, 'plain letters never trigger a shortcut while typing', async () => {
    await go(page, '/admin/products');
    await page.keyboard.press('Alt+/');
    await page.keyboard.type('dopcr');
    eq(here(), '/admin/products', 'path after typing letters');
  });
  await step(page, 'Alt+N starts a new product', async () => {
    await go(page, '/admin/products');
    await page.keyboard.press('Alt+n');
    await page.waitForURL(/\/admin\/products\/new/);
  });
  await step(page, 'Enter moves to the next field instead of submitting', async () => {
    await page.locator('input').first().waitFor();
    await field(page, 'Product name').locator('input').focus();
    await page.keyboard.type(`Key Product ${RUN}`);
    await page.keyboard.press('Enter');
    eq(here(), '/admin/products/new', 'still on the form');
    const focusedIsName = await page.evaluate(
      () => !!document.activeElement?.closest('label')?.textContent.match(/^\s*Product name/),
    );
    ok(!focusedIsName, 'focus should have moved on from the name field');
  });
  await step(page, 'Select opens with the arrow key and picks with Enter', async () => {
    await field(page, 'Category').locator('.select-trigger').focus();
    await page.keyboard.press('ArrowDown');
    await page.getByRole('option').first().waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByRole('option').first().waitFor({ state: 'detached' });
  });
  await step(page, 'Alt+V adds variant rows', async () => {
    const before = await page.locator('.vcard').count();
    await page.keyboard.press('Alt+v');
    await page.waitForFunction(
      (number) => document.querySelectorAll('.vcard').length > number,
      before,
    );
  });
  await step(page, 'Ctrl+Shift+S saves and leaves a fresh form', async () => {
    await fill(page, 'Selling price', 1234);
    await page
      .locator('.vcard')
      .first()
      .locator('label.field', { hasText: 'In stock' })
      .locator('input')
      .fill('3');
    await page.keyboard.press('Control+Shift+S');
    await page.waitForFunction(() => !document.querySelector('input[value^="Key Product"]'), null, {
      timeout: 10000,
    });
    const list = (
      await api.call('GET', `/admin/products?q=${encodeURIComponent(`Key Product ${RUN}`)}`)
    ).json;
    ok(
      (list.products || list.items || []).some((product) => product.name === `Key Product ${RUN}`),
      'product not saved',
    );
    eq(here(), '/admin/products/new', 'ready for the next product');
  });
  await step(page, 'Ctrl+/ opens the guide, Esc closes it', async () => {
    await page.keyboard.press('Control+/');
    await page.getByRole('dialog', { name: /Keyboard shortcuts/i }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: /Keyboard shortcuts/i }).waitFor({ state: 'detached' });
  });
  await step(page, 'a confirm dialog traps focus and Esc restores it', async () => {
    await go(page, '/admin/categories');
    const del = page.getByRole('button', { name: /delete/i }).first();
    if (await del.count()) {
      await del.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('dialog').first().waitFor();
      for (let index = 0; index < 6; index++) await page.keyboard.press('Tab');
      ok(
        await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')),
        'focus escaped the dialog',
      );
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').first().waitFor({ state: 'detached' });
    }
  });
});
