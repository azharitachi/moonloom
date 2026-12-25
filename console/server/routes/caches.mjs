// Routes: what is cached, and invalidating it. Owners and admins only (sales partners are refused before they get here).
import { actorStore } from '../lib/actor.mjs';
import { loadSettings } from '../../../scripts/lib/customers.mjs';
import { UserError } from '../../../scripts/lib/subscription-core.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import * as team from '../../../scripts/lib/team.mjs';
import { seen, unknownStore } from '../access.mjs';
import { cache, forget } from '../tasks.mjs';
import { Denied, NOT_HANDLED } from '../errors.mjs';

const cloudflare = () => ({
  token: process.env.CLOUDFLARE_API_TOKEN,
  account: process.env.CLOUDFLARE_ACCOUNT_ID || loadSettings().cfAccount,
});

export async function cacheRoutes({ method, path, body, m: match }) {
  if (!path.startsWith('/api/cache')) return NOT_HANDLED;
  const me = actorStore.getStore() || { role: 'owner' };
  if (!team.isApprover(me.role)) throw new Denied('Only an owner or an admin can do this.');
  const visible = await seen();

  if (method === 'GET' && path === '/api/cache') {
    const nameOf = (slug) => visible.customers.find((item) => item.slug === slug)?.name || slug;
    return {
      console: [...cache.entries()]
        .filter(([slug]) => visible.customers.some((item) => item.slug === slug))
        .map(([slug, entry]) => ({
          slug,
          name: nameOf(slug),
          ageSeconds: entry.at ? Math.round((Date.now() - entry.at) / 1000) : null, // null: an old answer kept until a fresh one arrives
        })),
      stores: visible.customers.map((item) => ({
        slug: item.slug,
        name: item.name,
        url: item.url || '',
      })),
      cloudflareConnected: !!(cloudflare().token && cloudflare().account),
    };
  }
  if (method === 'POST' && path === '/api/cache/console/clear') {
    if (body.slug) {
      if (!visible.customers.some((item) => item.slug === body.slug)) throw unknownStore();
      forget(body.slug);
      return { cleared: 1 };
    }
    let cleared = 0;
    for (const item of visible.customers)
      if (cache.has(item.slug)) {
        forget(item.slug);
        cleared += 1;
      }
    return { cleared };
  }
  const found = match(/^\/api\/cache\/([a-z0-9-]+)(?:\/(invalidate))?$/);
  if (!found) return NOT_HANDLED;
  const rec = visible.customers.find((item) => item.slug === found[1]);
  if (!rec) throw unknownStore();
  if (method === 'GET' && !found[2]) return ops.caches.storeCaches(rec, cloudflare());
  if (method === 'POST' && found[2] === 'invalidate') {
    if (body.what === 'all') {
      const dataVersion = await ops.caches.invalidateAll(rec);
      forget(rec.slug);
      return { dataVersion };
    }
    if (body.what === 'kv-all')
      return { deleted: await ops.caches.clearKv(rec, null, cloudflare()) };
    if (body.what === 'kv-keys') {
      const names = Array.isArray(body.keys)
        ? body.keys.filter((key) => typeof key === 'string').slice(0, 500)
        : [];
      if (!names.length) throw new UserError('Choose at least one cached answer.');
      return { deleted: await ops.caches.clearKv(rec, names, cloudflare()) };
    }
    throw new UserError('Unknown kind of invalidation.');
  }
  return NOT_HANDLED;
}
