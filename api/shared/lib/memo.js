// Small in-memory cache that lives as long as the worker isolate (or the Node process).
// An entry is reused while the store's data version is unchanged AND it is younger than the TTL.
// The version is bumped after every change made through the API (see bumpVersion), so shoppers see
// changes at once; the TTL only covers things that change with time (launch dates, deal windows) or
// are edited behind the API's back.
// Concurrent callers for the same key share one in-flight load.
const store = new Map();
const MAX = 600; // the catalog, its search answers and the small lists; the least recently used goes first

export const ttlOf = (env) => {
  const number = Number(env?.CACHE_TTL_SECONDS);
  return Number.isFinite(number) && number >= 0 ? number * 1000 : 30000;
};

export async function remember(key, { version, ttl }, load) {
  if (!ttl) return load();
  const hit = store.get(key);
  const now = Date.now();
  if (hit && hit.version === version && now - hit.at < ttl) {
    store.delete(key); // a hit moves the entry to the end, so a busy entry (the catalog) is never the one dropped
    store.set(key, hit);
    return hit.promise;
  }
  const promise = load();
  const entry = { version, at: now, promise };
  if (store.size >= MAX) store.delete(store.keys().next().value);
  store.set(key, entry);
  promise.catch(() => {
    if (store.get(key) === entry) store.delete(key);
  });
  return promise;
}

// Cache something read from the database, for the request's data version (db.cache is set by the subscription gate).
export const cached = (db, key, load) => remember(key, db.cache || {}, load);

export const forgetAll = () => store.clear();
export const forget = (key) => store.delete(key);
