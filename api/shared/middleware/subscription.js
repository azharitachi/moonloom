// Blocks shop use when the store's plan has ended, and raises the store's data version after every successful change.
import { expiredError, maintenanceError, statusOf } from '../services/store/subscription.js';
import { bumpVersion, readGate } from '../services/store/version.js';
import { ttlOf } from '../lib/memo.js';
import { announceShopChange } from '../lib/changeHooks.js';
import * as subscriptionRepo from '../repos/subscriptionRepo.js';

// After the subscription ends:
//   admins   -> every request answers "subscription ended" with the support contact
//   everyone else -> "maintenance" (the real reason is never shown to shoppers)
// Always open: the app token, /api/settings (the shop uses it to show the maintenance page in the store's own look)
// and the login route (it decides by who is logging in).
// Requests that use POST but change nothing the shop caches (page views, price quotes, sign-in, the app token, wishlist...).
const READ_ONLY_POSTS =
  /^\/api\/(app-token|auth\/|cart\/quote|branches\/options|products\/[^/]+\/view$|account\/(wishlist|prefs|addresses|profile|password)|orders\/track$)/;

// Writes that happen all day in a busy shop and change only stock or orders: checkout, paying, tracking, the till.
// They do NOT move the data version, or every sale would throw away the cached catalog and make the next shopper wait
// while the whole catalog is read again. Listings may show stock up to CACHE_TTL_SECONDS (30 by default) late; the product
// page, the cart and checkout always read the real stock. Changes made by an admin (products, prices, stock, promotions) still move it at once.
export const SHOP_FLOOR_WRITES =
  /^\/api\/(orders(\/(pay|payment-proof|track(\/.*)?))?|payments\/.*|pos\/(shift\/.*|quote|sales(\/[^/]+\/refund)?|holds(\/.*)?|rx\/upload))$/;

const OPEN = ['/api/app-token', '/api/settings'];

export async function subscriptionGate(context, next) {
  if (context.req.method === 'OPTIONS') return next();
  // One query answers both "is the subscription running" and "has the store changed since the cache was filled".
  const db = context.get('db');
  let row;
  let version = null;
  try {
    row = await readGate(db);
    version = row?.data_version ?? null;
    if (row && row.expires_at == null) row = null; // no subscription row: no limit
  } catch {
    row = await subscriptionRepo.get(db); // database not migrated to 0004 yet
  }
  context.set('dataVersion', version);
  if (version != null) context.header('X-Data-Version', String(version)); // lets the tests (and you, in the Network tab) see when the store last changed
  // Read by lib/memo.js. Only reads are cached: a request that changes data always reads fresh data (it may read back what it just wrote).
  const reading =
    context.req.method === 'GET' ||
    context.req.method === 'HEAD' ||
    READ_ONLY_POSTS.test(new URL(context.req.url).pathname);
  db.cache = { version, ttl: version == null || !reading ? 0 : ttlOf(context.env) };
  const status = statusOf(row);
  context.set('subscription', status);
  if (status.active) return next();
  const path = new URL(context.req.url).pathname;
  if (
    OPEN.includes(path) ||
    path.startsWith('/api/auth/login') ||
    /^\/api\/auth\/(forgot|reset)/.test(path)
  )
    return next();
  context.header('Retry-After', '600');
  if (['admin', 'staff'].includes(context.get('user')?.role)) throw expiredError(status);
  throw maintenanceError();
}

// After a change made through the API succeeds, move the data version on so cached catalog data is dropped everywhere.
export async function versionBump(context, next) {
  await next();
  const { method } = context.req;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return;
  if (context.res.status >= 400 || context.get('dataVersion') == null) return;
  const path = new URL(context.req.url).pathname;
  if (READ_ONLY_POSTS.test(path) || SHOP_FLOOR_WRITES.test(path)) return;
  await bumpVersion(context.get('db'));
  announceShopChange(context.get('db')); // e.g. large-shop mode keeps its product index current
}
