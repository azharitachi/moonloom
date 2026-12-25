// A shared cache for the answers that are expensive to work out: large-shop mode keeps the search answers and the filter counts
// in Cloudflare KV, so every instance of the shop (and every visit until the shop changes) reuses them instead of asking the
// database again. Answers are stored under the index version (see catalog/indexBuild.js), so a change an admin makes gives
// every question a new key and nothing stale is ever read: the old keys are simply never asked for again, and expire by themselves.
// KV is optional: with no CACHE binding (or with caching off, CACHE_TTL_SECONDS=0) the answer is worked out each time.
export async function kvRemember(db, key, seconds, load) {
  const { kv } = db;
  if (!kv || !db.cache?.ttl) return load();
  try {
    const hit = await kv.get(key, 'json');
    if (hit !== null && hit !== undefined) return hit;
  } catch {
    /* KV unreachable: work it out */
  }
  const value = await load();
  const write = Promise.resolve(
    kv.put(key, JSON.stringify(value), { expirationTtl: Math.max(60, seconds) }),
  ).catch(() => {});
  if (db.defer) db.defer(write);
  return value;
}
