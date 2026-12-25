import { RUN, adminLogin, fill, go, section, step } from '../harness.mjs';

section('categories', async (page) => {
  await adminLogin(page);
  const name = `E2E Category ${RUN}`;
  await step(page, 'create a category', async () => {
    await go(page, '/admin/categories');
    await page
      .getByRole('button', { name: /new category|add category|add/i })
      .first()
      .click();
    await fill(page, 'Category name', name);
    await page.getByRole('button', { name: 'Save category' }).click();
    await page.getByText(name).first().waitFor();
  });
  await step(page, 'search and rename it', async () => {
    await page.getByPlaceholder('Search categories…').fill('E2E Category');
    await page.getByText(name).first().click();
    await fill(page, 'Category name', `${name} B`);
    await page.getByRole('button', { name: 'Save category' }).click();
    await page.getByText(`${name} B`).first().waitFor();
  });
  await step(page, 'delete it', async () => {
    await page.getByText(`${name} B`).first().click();
    await page
      .getByRole('button', { name: /^delete$/i })
      .first()
      .click();
    await page
      .getByRole('button', { name: /^Delete \w+/ })
      .last()
      .click();
    await page.getByText(`${name} B`).first().waitFor({ state: 'detached', timeout: 8000 });
  });
});
