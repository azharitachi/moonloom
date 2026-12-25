// Picks the database for this store: Cloudflare D1, or Postgres/Neon when DB_DRIVER says so.
import { createD1 } from './d1.js';
import { createPostgres } from './postgres.js';

/**
 * Picks the database driver from env vars only:
 *   DB_DRIVER=d1        (default) -> D1 binding "DB"
 *   DB_DRIVER=postgres            -> DATABASE_URL (e.g. Neon)
 * Every repository talks to the same interface: all / first / run / batch.
 */
export function createDb(env) {
  const driver = (env.DB_DRIVER || 'd1').toLowerCase();
  if (driver === 'postgres') {
    if (!env.DATABASE_URL) throw new Error('DB_DRIVER=postgres requires DATABASE_URL');
    return createPostgres(env.DATABASE_URL);
  }
  if (!env.DB) throw new Error('D1 binding "DB" is missing in wrangler.toml');
  return createD1(env.DB);
}
