// Pictures typed as web addresses are copied into our own storage when saved. No network: a pretend fetch and bucket.
import assert from 'node:assert/strict';
import {
  copyToStorage,
  localizeList,
  safeAddress,
} from '../../api/shared/services/media/localize.js';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const HTML = new TextEncoder().encode('<html>not a picture</html>');
const stored = new Map();
const env = { MEDIA: { put: async (key, bytes, meta) => stored.set(key, { bytes, meta }) } };
const asked = [];
const fakeFetch = async (address) => {
  asked.push(address);
  const { hostname, pathname } = new URL(address);
  if (pathname === '/redirect') {
    return new Response(null, {
      status: 302,
      headers: { location: 'http://127.0.0.1/secret.jpg' },
    });
  }
  if (pathname === '/hop') {
    return new Response(null, {
      status: 302,
      headers: { location: 'https://img.example.com/ok.jpg' },
    });
  }
  if (pathname === '/page.jpg')
    return new Response(HTML, { headers: { 'content-type': 'image/jpeg' } });
  if (pathname === '/big.jpg')
    return new Response(JPEG, { headers: { 'content-length': String(6e6) } });
  if (hostname === 'gone.example.com') return new Response('no', { status: 404 });
  return new Response(JPEG, { headers: { 'content-type': 'application/octet-stream' } });
};

for (const bad of [
  'http://img.example.com/a.jpg',
  'https://127.0.0.1/a.jpg',
  'https://[::1]/a.jpg',
  'https://localhost/a.jpg',
  'https://intranet/a.jpg',
  'https://printer.local/a.jpg',
  'https://user:pw@img.example.com/a.jpg',
  'https://img.example.com:8443/a.jpg',
  'ftp://img.example.com/a.jpg',
  'not a link',
])
  assert.equal(safeAddress(bad), null, bad);
assert.ok(safeAddress('https://img.example.com/a.jpg'));
ok('only public https addresses are fetched; private, local and odd ones are refused');

const link = await copyToStorage(env, 'https://img.example.com/a.jpg', fakeFetch);
assert.match(link, /^\/api\/media\/[0-9a-f-]+\.jpg$/);
const [{ meta }] = [...stored.values()];
assert.equal(meta.httpMetadata.contentType, 'image/jpeg');
assert.match(meta.httpMetadata.cacheControl, /immutable/);
ok(
  'a picture is copied to storage as /api/media/... (type decided by its bytes, cached for a year)',
);

assert.equal(await copyToStorage(env, 'https://img.example.com/page.jpg', fakeFetch), null);
assert.equal(await copyToStorage(env, 'https://img.example.com/big.jpg', fakeFetch), null);
assert.equal(await copyToStorage(env, 'https://gone.example.com/a.jpg', fakeFetch), null);
ok('an HTML page called .jpg, a file over 5 MB and a missing file are not stored');

assert.equal(await copyToStorage(env, 'https://img.example.com/redirect', fakeFetch), null);
assert.ok(
  !asked.some((address) => address.includes('127.0.0.1')),
  'the private hop was never fetched',
);
assert.match(await copyToStorage(env, 'https://img.example.com/hop', fakeFetch), /^\/api\/media\//);
ok('a redirect to a private address is refused; a redirect to a public one is followed');

const before = stored.size;
const list = await localizeList(
  env,
  ['/api/media/own.jpg', 'https://img.example.com/b.jpg', 'https://gone.example.com/c.jpg'],
  { fetchFn: fakeFetch },
);
assert.equal(list.links[0], '/api/media/own.jpg');
assert.match(list.links[1], /^\/api\/media\//);
assert.equal(list.links[2], 'https://gone.example.com/c.jpg', 'kept as typed');
assert.equal(list.failed, 1);
assert.equal(stored.size, before + 1);
ok('a product list: ours stay, copied ones are swapped, a failing one is kept and counted');

const off = await localizeList({}, ['https://img.example.com/b.jpg'], { fetchFn: fakeFetch });
assert.deepEqual(off, { links: ['https://img.example.com/b.jpg'], failed: 0 });
ok('with no storage switched on, addresses stay as typed and nothing is reported');

console.log(`${count} checks passed`);
