// The Worker entry point: builds the app, mounts the shop, admin and staff routes, serves the web pages, and runs the scheduled jobs.
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { originOk } from './shared/middleware/appGuard.js';
import { dbMiddleware } from './shared/middleware/db.js';
import { loadUser } from './shared/middleware/auth.js';
import { subscriptionGate, versionBump } from './shared/middleware/subscription.js';
import { auditTrail } from './shared/middleware/audit.js';
import { mediaLinks } from './shared/middleware/mediaLinks.js';
import { countRequest } from './shared/services/store/requestLimit.js';
import { errorHandler, requestLog } from './shared/middleware/error.js';
import adminRoutes from './admin/routes/index.js';
import branchRoutes from './admin/routes/apps/branch.js';
import stockRoutes from './admin/routes/apps/stock.js';
import posRoutes from './admin/routes/apps/pos.js';
import pharmacistRoutes from './admin/routes/apps/pharmacist.js';
import publicRoutes from './storefront/routes/index.js';
import { createDb } from './shared/db/index.js';
import { configureLogging } from './shared/lib/log.js';
import { releaseUnpaid, sendDue } from './shared/services/appointments/reminders.js';
import { flushDue } from './shared/services/taxReporting/index.js';
import { refreshAfterChange, refreshIfDue } from './storefront/services/catalog/indexBuild.js';
import { onShopChange } from './shared/lib/changeHooks.js';

onShopChange(refreshAfterChange);

const app = new Hono();

// Browsers from other websites get no CORS permission; only this site (and APP_ORIGINS) may read responses.
app.use(
  '/api/*',
  cors({
    origin: (origin, item) => (originOk(item, origin) ? origin : ''),
    allowHeaders: ['Content-Type', 'Authorization', 'X-App-Token'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['X-Refreshed-Token'],
  }),
);
app.use('/api/*', dbMiddleware);
app.use('/api/*', mediaLinks); // photos for shoppers come from the store's image address when it has one
app.use('/api/*', requestLog);
app.use('/api/*', loadUser);
app.use('/api/*', auditTrail); // who changed what (Admin -> Activity)
app.use('/api/*', versionBump);
app.use('/api/*', subscriptionGate);
app.use('/api/*', async (item, next) => {
  await countRequest(item); // the daily cap on shopper traffic (see services/requestLimit.js)
  await next();
});

app.route('/api/admin', adminRoutes);
app.route('/api/branch', branchRoutes);
app.route('/api/stock', stockRoutes);
app.route('/api/pos', posRoutes);
app.route('/api/pharmacist', pharmacistRoutes);
app.route('/api', publicRoutes);

app.notFound((context) => context.json({ error: 'Not found' }, 404));
app.onError(errorHandler);

// Every few minutes: send the invoices that could not be sent earlier (FBR or the authority was unreachable). Needs the cron trigger in wrangler.toml.
async function scheduled(_event, env, ctx) {
  configureLogging(env);
  ctx.waitUntil(flushDue(createDb(env), env, 20));
  // Appointments: reminders before the visit, and the time of an unpaid online booking is given back
  ctx.waitUntil(
    (async () => {
      const db = createDb(env);
      await releaseUnpaid(db);
      await sendDue(db, env, ctx);
    })().catch((error) => console.error('appointments job failed', error.message)),
  );
  // Large-shop mode: keep the product index fresh (changes, sales that moved stock, promotions that started or ended).
  if (String(env.CATALOG_MODE || '').toLowerCase() === 'indexed')
    ctx.waitUntil(refreshIfDue(createDb(env)).catch(() => {}));
}

export default { fetch: app.fetch, scheduled };
