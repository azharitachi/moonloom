import { BASE, api, eq, ok, productsApi, section, step } from '../harness.mjs';

section('security', async (page) => {
  await step(page, 'orders refused without the app token', async () => {
    const response = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE },
      body: '{}',
    });
    eq(response.status, 403, 'POST /api/orders without token');
  });
  await step(page, 'admin writes refused from a foreign origin', async () => {
    const response = await fetch(`${BASE}/api/admin/categories`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        authorization: `Bearer ${api.token}`,
      },
      body: '{"name":"x"}',
    });
    ok([401, 403].includes(response.status), `expected 401/403, got ${response.status}`);
  });
  await step(page, 'admin API refuses a shopper / no login', async () => {
    const response = await api.call('GET', '/admin/orders', null, { auth: false });
    ok([401, 403].includes(response.status), `expected 401/403, got ${response.status}`);
  });
  await step(page, 'cost prices never appear in the public API', async () => {
    const txt = JSON.stringify(await productsApi());
    ok(!txt.includes('cost_price'), 'cost_price leaked in /api/products');
  });
});
