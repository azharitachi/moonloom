// Photos from the store's own image address: what shoppers get, what stays private, and the Cloudflare calls.
import assert from 'node:assert/strict';
import http from 'node:http';

const calls = [];
const fake = http.createServer((req, res) => {
  let text = '';
  req.on('data', (event) => (text += event));
  req.on('end', () => {
    calls.push(`${req.method} ${req.url} ${text}`);
    res.setHeader('content-type', 'application/json');
    const have = calls.filter((call) => call.startsWith('POST')).length;
    res.end(
      JSON.stringify({
        success: true,
        result:
          req.method === 'GET' ? { domains: have ? [{ domain: 'acme-img.shop.pk' }] : [] } : {},
      }),
    );
  });
});
await new Promise((resolve) => fake.listen(4797, resolve));
process.env.CF_API_BASE = 'http://127.0.0.1:4797';
const { Hono } = await import('hono');
const { mediaLinks, withMediaBase } = await import('../../api/shared/middleware/mediaLinks.js');
const { attachImageHost, imageHostFor } = await import('../../console/server/lib/domain.mjs');
const ok = (match) => console.log(`  ✓ ${match}`);

const mk = (env) => {
  const app = new Hono();
  app.use('/api/*', mediaLinks);
  app.get('/api/products', (item) =>
    item.json({ items: [{ image: '/api/media/a.webp', more: ['/api/media/returns/b.mp4'] }] }),
  );
  app.get('/api/orders/1', (item) =>
    item.json({
      proof: '/api/media/proofs/p.jpg',
      rx: '/api/media/rx/x.png',
      ok: '/api/media/z.png',
    }),
  );
  app.get('/api/admin/products', (item) => item.json({ image: '/api/media/a.webp' }));
  app.get('/api/page', (item) => item.html('<img src="/api/media/a.webp">'));
  app.post('/api/products', (item) => item.json({ image: '/api/media/a.webp' }));
  app.post('/api/admin/echo', async (item) => item.json({ got: await item.req.json() }));
  return (path, method = 'GET', body) =>
    app.request(
      path,
      { method, ...(body ? { body, headers: { 'content-type': 'application/json' } } : {}) },
      env,
    );
};
const base = 'https://acme-img.shop.pk';
const on = mk({ MEDIA_PUBLIC_URL: `${base}/` });
const off = mk({});

let data = await (await on('/api/products')).json();
assert.equal(data.items[0].image, `${base}/a.webp`);
assert.equal(data.items[0].more[0], `${base}/returns/b.mp4`);
ok('shoppers get photos and return videos from the image address (a trailing slash is fine)');

data = await (await on('/api/orders/1')).json();
assert.equal(data.proof, '/api/media/proofs/p.jpg');
assert.equal(data.rx, '/api/media/rx/x.png');
assert.equal(data.ok, `${base}/z.png`);
ok('prescriptions and bank receipts always stay behind the shop');

assert.equal((await (await on('/api/admin/products')).json()).image, `${base}/a.webp`);
assert.equal((await (await on('/api/products', 'POST')).json()).image, '/api/media/a.webp');
assert.match(await (await on('/api/page')).text(), /"\/api\/media\/a\.webp"/);
ok('admin lists use the image address too; writes and non-JSON pages are left as stored');

const saved = await (
  await on(
    '/api/admin/echo',
    'POST',
    JSON.stringify({ images: [`${base}/a.webp`, 'https://x.com/b.jpg'] }),
  )
).json();
assert.deepEqual(saved.got.images, ['/api/media/a.webp', 'https://x.com/b.jpg']);
ok('what an admin saves has the image address turned back into /api/media/ (other addresses stay)');

assert.equal((await (await off('/api/products')).json()).items[0].image, '/api/media/a.webp');
assert.equal(withMediaBase('x', ''), 'x');
ok('with no image address nothing changes');

assert.equal(imageHostFor('acme', 'Shop.PK'), 'acme-img.shop.pk');
const currentAttachImageHost = await attachImageHost('t', {
  accountId: 'AC',
  zoneId: 'Z',
  bucket: 'acme-media',
  host: 'acme-img.shop.pk',
});
assert.equal(currentAttachImageHost.created, true);
assert.match(
  calls.at(-1),
  /^POST \/accounts\/AC\/r2\/buckets\/acme-media\/domains\/custom \{.*"zoneId":"Z"/,
);
const value = await attachImageHost('t', {
  accountId: 'AC',
  zoneId: 'Z',
  bucket: 'acme-media',
  host: 'acme-img.shop.pk',
});
assert.equal(value.created, false);
ok('the bucket gets its address once; running it again changes nothing');
fake.close();
console.log('\nmedia: all checks passed');
