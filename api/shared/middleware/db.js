import { createDb } from '../db/index.js';

// Every request gets a database handle that counts its round trips. The count and the time spent waiting for the database
// go back in the Server-Timing header (visible in the browser's Network tab), so a slow page can be traced to its queries.
export async function dbMiddleware(context, next) {
  const db = createDb(context.env);
  const object = { n: 0, ms: 0 };
  const timed =
    (fn) =>
    async (...value) => {
      const t0 = Date.now();
      object.n++;
      try {
        return await fn(...value);
      } finally {
        object.ms += Date.now() - t0;
      }
    };
  context.set('db', {
    ...db,
    all: timed(db.all.bind(db)),
    first: timed(db.first.bind(db)),
    run: timed(db.run.bind(db)),
    batch: timed(db.batch.bind(db)),
    // Large-shop mode (see services/catalog/indexStore.js), and a way to carry on after the response has been sent.
    kv: context.env.CACHE || null, // Workers KV (optional): see lib/kvcache.js
    catalogMode: String(context.env.CATALOG_MODE || '').toLowerCase(),
    defer: (promise) => {
      try {
        context.executionCtx.waitUntil(promise);
      } catch {
        promise.catch(() => {});
      }
    },
  });
  await next();
  context.res.headers.set('Server-Timing', `db;desc="${object.n} queries";dur=${object.ms}`);
  context.res.headers.set('X-DB-Queries', String(object.n));
}
