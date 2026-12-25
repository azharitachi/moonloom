import { eq, go, ok, productsApi, section, step } from '../harness.mjs';

// Switching between the light and the dark look: nothing from the dark look may stay behind, and the toast stays readable.
section('dark-mode', async (page) => {
  const look = () =>
    page.evaluate(() => {
      const color = (node) => (node ? getComputedStyle(node).backgroundColor : null);
      return {
        mode: document.documentElement.dataset.mode,
        inline: document.documentElement.style.getPropertyValue('--surface'),
        page: color(document.body),
        box: color(document.querySelector('header input')),
        heart: color(document.querySelector('.heart-page')),
      };
    });
  const toggle = () => page.getByTestId('mode-toggle').first().click();
  let light;

  await step(page, 'the shop starts in the light look', async () => {
    await page.addInitScript(() => localStorage.setItem('ml_mode', 'light'));
    await go(page, `/product/${(await productsApi()).items[0].slug}`);
    await page.locator('.heart-page').first().waitFor();
    light = await look();
    eq(light.mode, 'light', 'mode');
  });

  await step(page, 'the dark look changes the page and the heart button', async () => {
    await toggle();
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'dark');
    const dark = await look();
    ok(dark.page !== light.page, 'the page background did not change');
    ok(dark.heart !== light.heart, 'the heart button stayed light');
  });

  await step(page, 'a message that pops up is readable in the dark look', async () => {
    await page.locator('.heart-page').first().click(); // a guest is asked to log in
    const toast = page.locator('.toast').first();
    await toast.waitFor();
    const contrast = await toast.evaluate((node) => {
      const channels = (text) =>
        text
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map(Number);
      const level = (rgb) => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      const style = getComputedStyle(node);
      return Math.abs(level(channels(style.backgroundColor)) - level(channels(style.color)));
    });
    ok(
      contrast > 0.4,
      `the message text and its background are too close (${contrast.toFixed(2)})`,
    );
  });

  await step(page, 'switching back to light leaves nothing of the dark look behind', async () => {
    await toggle();
    await page.waitForFunction(() => document.documentElement.dataset.mode === 'light');
    const back = await look();
    eq(back.inline, '', 'a dark-only variable (--surface) is still set on the page');
    eq(back.page, light.page, 'page background');
    eq(back.box, light.box, 'search box');
    eq(back.heart, light.heart, 'heart button');
  });
});
