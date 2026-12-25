// The shared-cache (Workers KV) part of invalidation, against a pretend Cloudflare. No network.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearKv, kvNamespaceOf, storeCaches } from '../../scripts/lib/ops/caches.mjs';
import { root } from '../../scripts/lib/subscription-core.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);
const slug = 'cachetest';
const file = join(root, `wrangler.${slug}.toml`);
const ID = 'a'.repeat(32);
try {
  writeFileSync(
    file,
    `name = "x"\n\n[[kv_namespaces]]\nbinding = "OTHER"\nid = "${'b'.repeat(32)}"\n\n[[kv_namespaces]]\nbinding = "CACHE"\nid = "${ID}"\n`,
  );
  const rec = { slug };
  assert.equal(kvNamespaceOf(rec), ID);
  assert.equal(kvNamespaceOf({ slug: 'nothere' }), '');
  ok('the shared cache is found by its CACHE binding, not by order');

  const calls = [];
  const store = new Map(Array.from({ length: 2500 }, (_, index) => [`k${index}`, true]));
  const order = [...store.keys()];
  const fakeFetch = async (url, options = {}) => {
    calls.push([options.method || 'GET', url.replace('https://api.cloudflare.com/client/v4', '')]);
    assert.equal(options.headers.authorization, 'Bearer tok');
    const path = new URL(url).pathname;
    if (path.endsWith('/bulk/delete')) {
      JSON.parse(options.body).forEach((key) => store.delete(key));
      return Response.json({ success: true, result: {} });
    }
    const cursor = new URL(url).searchParams.get('cursor') || '';
    const left = order
      .slice(cursor ? order.indexOf(cursor) + 1 : 0)
      .filter((name) => store.has(name));
    const page = left.slice(0, 1000);
    const next = left.length > 1000 ? page.at(-1) : '';
    return Response.json({
      success: true,
      result: page.map((name) => ({ name })),
      result_info: { cursor: next },
    });
  };
  const some = await clearKv(rec, ['k1', 'k2'], {
    token: 'tok',
    account: 'acct',
    fetchFn: fakeFetch,
  });
  assert.equal(some, 2);
  assert.equal(store.size, 2498);
  ok('chosen answers are deleted');

  const all = await clearKv(rec, null, { token: 'tok', account: 'acct', fetchFn: fakeFetch });
  assert.equal(all, 2498);
  assert.equal(store.size, 0);
  ok('emptying walks every page of keys and deletes them all');

  await assert.rejects(clearKv(rec, null, { token: '', account: 'acct' }), /Connect Cloudflare/);
  await assert.rejects(
    clearKv({ slug: 'nothere' }, null, { token: 't', account: 'a' }),
    /no shared cache/,
  );
  ok('without Cloudflare connected, or without a cache, it says so');

  const denied = async () =>
    Response.json({ success: false, errors: [{ message: 'no' }] }, { status: 403 });
  await assert.rejects(
    clearKv(rec, ['x'], { token: 'tok', account: 'acct', fetchFn: denied }),
    /Workers KV Storage: Edit/,
  );
  ok('a token without KV permission gets a plain message');
  void storeCaches;
  console.log(`${count} checks passed`);
} finally {
  rmSync(file, { force: true });
}
