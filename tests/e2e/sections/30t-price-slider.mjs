import { eq, go, ok, section, step, api } from '../harness.mjs';

// The price filter is a two-handle slider (mouse, finger and keyboard) with the two prices as numbers above it; the banner can wear a pattern.
section('price-slider', async (page) => {
  const bounds = () => {
    const url = new URL(page.url());
    return [url.searchParams.get('minPrice'), url.searchParams.get('maxPrice')];
  };
  const thumb = (which) => page.locator('.range-thumb').nth(which);
  const priceBox = (name) => page.locator(`.range-values input[aria-label="${name}"]`);

  await page.addInitScript(() => localStorage.setItem('ml_cart_open', '0'));
  await go(page, '/shop');
  await page.locator('[data-testid="price-range"]').first().waitFor();

  await step(page, 'the keyboard moves the lowest handle and the list is filtered', async () => {
    await thumb(0).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.waitForURL(/minPrice=/);
    await page.waitForTimeout(700);
    const [min, max] = bounds();
    ok(Number(min) > 0, `a lowest price is set: ${min}`);
    eq(max, null, 'no highest price yet');
    eq(await thumb(0).getAttribute('aria-valuenow'), min, 'the handle shows the same price');
  });

  await step(page, 'typing a highest price moves the other handle', async () => {
    const top = Number(await thumb(1).getAttribute('aria-valuemax'));
    const typed = String(Math.round((Number(bounds()[0]) + top) / 2));
    await priceBox('Highest price').fill(typed);
    await priceBox('Highest price').press('Enter');
    await page.waitForURL(new RegExp(`maxPrice=${typed}`));
    eq(await thumb(1).getAttribute('aria-valuenow'), typed, 'the handle follows the typed price');
  });

  await step(page, 'dragging a handle with the mouse sets the price', async () => {
    const before = bounds()[1];
    await page.locator('.range-track').first().scrollIntoViewIfNeeded();
    const track = await page.locator('.range-track').first().boundingBox();
    const handle = await thumb(1).boundingBox();
    await page.mouse.move(handle.x + 11, handle.y + 11);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.3, handle.y + 11, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction((old) => !location.search.includes(`maxPrice=${old}`), before);
    const [min, max] = bounds();
    ok(Number(max) > Number(min), `the new range is ${min} to ${max}`);
  });

  await step(
    page,
    'the handles cannot cross, and Home puts the lowest back to the start',
    async () => {
      await thumb(0).focus();
      await page.keyboard.press('End');
      const low = Number(await thumb(0).getAttribute('aria-valuenow'));
      const high = Number(await thumb(1).getAttribute('aria-valuenow'));
      ok(low <= high, `crossed? ${low} ${high}`);
      // let the list settle (the filter is applied a moment after the last key), then press Home on the handle
      await page.waitForTimeout(1200);
      await thumb(0).focus();
      await page.keyboard.press('Home');
      await page.waitForFunction(() => !location.search.includes('minPrice='));
    },
  );

  await step(page, 'the banner pattern is saved, shown, and refused when unknown', async () => {
    const before = (await api.call('GET', '/admin/appearance')).json.config;
    const save = async (art) =>
      (
        await api.call('PUT', '/admin/appearance', {
          ...before,
          theme: { ...before.theme, art },
        })
      ).json.config.theme.art;
    eq(await save('waves'), 'waves', 'waves is saved');
    await go(page, '/');
    ok(
      (
        await page.evaluate(() => document.documentElement.style.getPropertyValue('--hero-art'))
      ).startsWith('url('),
      'the page carries the pattern',
    );
    eq(await save('<script>'), 'none', 'an unknown pattern falls back to plain colour');
    await save(before.theme.art || 'none');
  });
});
