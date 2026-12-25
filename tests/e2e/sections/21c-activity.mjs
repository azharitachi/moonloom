import { api, eq, ok, section, step, adminLogin, go } from '../harness.mjs';

// Who did what: staff changes are written to the history and shown under Admin -> Activity.
section('activity', async (page) => {
  const name = `Activity cat ${Date.now().toString(36)}`;
  let id;
  await step(page, 'a change made by the owner is recorded with who, what and when', async () => {
    const made = await api.call('POST', '/admin/categories', { name });
    eq(made.status, 201, JSON.stringify(made.json));
    id = made.json.category?.id || made.json.id;
    const result = (await api.call('GET', `/admin/activity?q=${encodeURIComponent(name)}`)).json;
    ok(result.items.length >= 1, 'the new category shows in the history');
    const row = result.items[0];
    eq(row.user_email, 'admin@moonloom.pk', 'who');
    eq(row.role, 'admin', 'role');
    eq(row.entity, 'categories', 'area');
    ok(/Added/.test(row.summary), row.summary);
    eq(row.detail?.name, name, 'what was entered');
    ok(!!row.at, 'when');
  });

  await step(page, 'changes, removals and sign-ins are recorded; reading is not', async () => {
    if (id) {
      eq(
        (await api.call('PUT', `/admin/categories/${id}`, { name: `${name} v2` })).status,
        200,
        'rename',
      );
      eq((await api.call('DELETE', `/admin/categories/${id}`)).status, 200, 'delete');
    }
    const before = (await api.call('GET', '/admin/activity?limit=100')).json.items.length;
    await api.call('GET', '/admin/categories?limit=5');
    await api.call('GET', '/admin/products?limit=5');
    eq(
      (await api.call('GET', '/admin/activity?limit=100')).json.items.length,
      before,
      'reads add nothing',
    );
    const all = (await api.call('GET', `/admin/activity?q=${encodeURIComponent(id)}`)).json.items;
    ok(
      all.some((item) => /Changed/.test(item.summary)),
      'the rename is there',
    );
    ok(
      all.some((item) => /Removed/.test(item.summary)),
      'the removal is there',
    );
    const signin = (await api.call('GET', '/admin/activity?entity=sign-in')).json.items;
    ok(signin.length >= 1 && signin[0].summary === 'Signed in', 'sign-ins are recorded');
  });

  await step(page, 'passwords, tokens and keys are never kept', async () => {
    await api.call('POST', '/admin/categories', {
      name: `${name} s`,
      password: 'super-secret-pw',
      integrity_salt: 'salty-secret',
      apiToken: 'tok-123',
    });
    const text = JSON.stringify((await api.call('GET', '/admin/activity?limit=100')).json);
    ok(!/super-secret-pw|salty-secret|tok-123/.test(text), 'no secret in the history');
  });

  await step(page, 'filters work, and only the owner can read the history', async () => {
    const byUser = (await api.call('GET', '/admin/activity?user=nobody@example.com')).json;
    eq(byUser.items.length, 0, 'a person with no changes');
    const area = (await api.call('GET', '/admin/activity?entity=categories')).json;
    ok(
      area.items.length > 0 && area.items.every((item) => item.entity === 'categories'),
      'by area',
    );
    ok(area.users.includes('admin@moonloom.pk'), 'the filter lists who has acted');
    eq(
      (await api.call('GET', '/admin/activity', null, { auth: false })).status,
      401,
      'signed out is refused',
    );
  });

  await step(page, 'in the browser: Activity is in the menu and lists the changes', async () => {
    await adminLogin(page);
    await go(page, '/admin/activity');
    await page.getByTestId('activity-page').waitFor();
    await page.getByTestId('activity-row').first().waitFor();
    ok((await page.getByTestId('activity-row').count()) > 0, 'rows are shown');
    ok(
      await page.locator(':is(.admin-nav, .sec-tabs) a', { hasText: /^Activity/ }).count(),
      'Activity in the menu',
    );
    await page.getByTestId('activity-search').fill(name);
    await page.waitForTimeout(800);
    ok((await page.getByTestId('activity-row').count()) >= 1, 'search finds it');
    await page.screenshot({ path: 'e2e-report/activity.png' });
  });
});
