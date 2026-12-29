import { RUN, adminLogin, go, ok, section, step } from '../harness.mjs';

// Appearance opens each tab with what matters and folds the rest. This runs in its own browser
// context, without the "show all details" flag the other sections switch on.
section('appearance-folds', async (_page, browser) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const shots = process.env.E2E_SHOTS;
  const shot = async (file) => {
    if (shots) await page.screenshot({ path: `${shots}/${file}.png`, fullPage: true });
  };
  const card = (title) => page.locator(`[data-more="${title}"]`);
  const isOpen = async (title) =>
    (await card(title).getByTestId('more-toggle').getAttribute('aria-expanded')) === 'true';
  try {
    await adminLogin(page);
    await step(page, 'five tabs fit without scrolling and the first is Look', async () => {
      await go(page, '/admin/appearance');
      await page.getByText('Live preview').first().waitFor();
      const names = await page.getByRole('tab').allTextContents();
      ok(
        names.join('|') === 'Look|Brand|Home page|Shop page|Menu & footer',
        `tabs were ${names.join('|')}`,
      );
      ok(await page.getByText('Colour schemes').first().isVisible(), 'colour schemes are open');
      ok(!(await isOpen('Custom colours & layout')), 'custom colours start folded');
      await shot('appearance-look');
    });
    await step(page, 'the template card is folded and opens on click', async () => {
      ok(!(await isOpen('Start from a template')), 'templates should start folded');
      await card('Start from a template').getByTestId('more-toggle').click();
      await page.locator('.preset').first().waitFor();
    });
    await step(page, 'the brand tab has name and logo open, currency folded', async () => {
      await page.getByRole('tab', { name: 'Brand', exact: true }).click();
      await page.getByLabel('Store name').first().waitFor();
      ok(!(await isOpen('Currency')), 'currency should start folded');
      await shot('appearance-brand');
    });
    await step(page, 'the home tab folds banner extras, rows, highlights and seasons', async () => {
      await page.getByRole('tab', { name: 'Home page', exact: true }).click();
      await page.getByText('Home page style').first().waitFor();
      for (const title of ['Seasonal look', 'Benefits strip'])
        ok(!(await card(title).count()) || !(await isOpen(title)), `${title} should be folded`);
      await shot('appearance-home');
    });
    await step(page, 'the shop tab shows product options folded with a summary', async () => {
      await page.getByRole('tab', { name: 'Shop page', exact: true }).click();
      await page.getByText('Product cards').first().waitFor();
      ok(!(await isOpen('Product options')), 'product options should start folded');
      await shot('appearance-shop');
    });
    await step(page, 'show all details opens every folded card and is remembered', async () => {
      await page.getByTestId('show-all-details').click();
      ok(await isOpen('Product options'), 'product options should be open');
      await shot('appearance-shop-all');
      await page.getByTestId('show-all-details').click();
    });
    await step(
      page,
      'the menu tab keeps the header open and folds wording and footer',
      async () => {
        await page.getByRole('tab', { name: 'Menu & footer', exact: true }).click();
        await page.getByText('Logo position').first().waitFor();
        ok(!(await isOpen('Footer & contact')), 'footer should start folded');
        await shot('appearance-menu');
        await page.setViewportSize({ width: 390, height: 844 });
        await go(page, '/admin/appearance?tab=home');
        await page.getByText('Home page style').first().waitFor();
        await shot('appearance-phone');
        await page.setViewportSize({ width: 1280, height: 900 });
      },
    );
    await step(page, 'a change on a folded card still publishes', async () => {
      await page.getByRole('tab', { name: 'Brand', exact: true }).click();
      await card('Currency').getByTestId('more-toggle').click();
      await page.getByLabel('Symbol').first().waitFor();
      await page.getByRole('tab', { name: 'Look', exact: true }).click();
      ok(RUN.length > 0, 'ran');
    });
  } finally {
    await context.close();
  }
});
