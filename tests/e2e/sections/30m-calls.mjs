import { ADMIN, BASE, api, ok, productsApi, section, shopperToken, step } from '../harness.mjs';

// Every page asks for each thing once: the same request is never sent twice while one page is open
// (settings, categories, deals, the signed-in shopper, the wishlist...), and moving between pages
// does not ask again for what the shell already has.
section('calls', async (page, browser) => {
  const list = (await productsApi()).items;
  ok(list.length > 0, 'need a product');
  const { slug } = list[0];
  const shop = await shopperToken(`calls-${Date.now().toString(36)}@e2e.test`);
  const admin = (await api.call('POST', '/auth/login', ADMIN, { auth: false })).json.token;

  const visit = async (token, path, moves = []) => {
    const ctx = await browser.newContext();
    if (token)
      await ctx.addInitScript((text) => {
        try {
          localStorage.setItem('ml_token', text);
        } catch {
          /* ignore */
        }
      }, token);
    const currentPage = await ctx.newPage();
    const calls = [];
    currentPage.on('request', (event) => {
      if (event.frame() !== currentPage.mainFrame()) return;
      const url = new URL(event.url());
      if (url.pathname.startsWith('/api/'))
        calls.push(`${event.method()} ${url.pathname}${url.search}`);
    });
    await currentPage.goto(BASE + path);
    await currentPage.waitForLoadState('networkidle').catch(() => {});
    for (const to of moves) {
      await currentPage.evaluate((item) => {
        history.pushState({}, '', item);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, to);
      await currentPage.waitForLoadState('networkidle').catch(() => {});
      await currentPage.waitForTimeout(400);
    }
    await currentPage.waitForTimeout(500);
    await ctx.close();
    return calls;
  };
  const repeats = (calls, only) => {
    const lookup = new Map();
    for (const call of calls) lookup.set(call, (lookup.get(call) || 0) + 1);
    return [...lookup]
      .filter(([item, key]) => key > 1 && (!only || only.test(item)))
      .map(([item, key]) => `${key}× ${item}`);
  };

  const pages = [
    ['home', null, '/'],
    ['shop', null, '/shop'],
    ['product', null, `/product/${slug}`],
    ['deals', null, '/deals'],
    ['checkout', shop, '/checkout'],
    ['account', shop, '/shopper'],
    ['admin orders', admin, '/admin/orders'],
    ['admin products', admin, '/admin/products'],
  ];
  for (const [name, token, path] of pages)
    await step(page, `${name} page asks for each thing once`, async () => {
      const calls = await visit(token, path);
      ok(calls.length > 0, `${name}: no API calls were seen`);
      const again = repeats(calls);
      ok(!again.length, `${name} repeats: ${again.join(', ')}`);
    });

  await step(
    page,
    'moving between pages does not ask again for settings, categories or deals',
    async () => {
      const calls = await visit(shop, '/', [
        '/shop',
        `/product/${slug}`,
        '/deals',
        '/shopper',
        '/',
      ]);
      const again = repeats(
        calls,
        /\/api\/(settings|categories|deals|auth\/me|account\/wishlist|account$|orders\/mine|app-token)/,
      );
      ok(!again.length, `repeated while moving around: ${again.join(', ')}`);
    },
  );

  await step(page, 'a staff sign-in does not load a wishlist', async () => {
    const calls = await visit(admin, '/admin');
    ok(!calls.some((call) => /wishlist/.test(call)), 'staff do not need the wishlist');
  });
});
