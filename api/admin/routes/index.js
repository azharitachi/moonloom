// Admin: puts every admin area under /api/admin, behind the admin login, and holds the small shared endpoints (plan, limits, activity, expiry dates).
import { Hono } from 'hono';
import { appOnly } from '../../shared/middleware/appGuard.js';
import { requireBackOffice } from '../../shared/middleware/teamAccess.js';
import { ALL } from '../../shared/lib/permissions.js';
import { getTeamMode } from '../../shared/services/team/access.js';
import team from './team.js';
import marketingAdmin from './marketing.js';
import reviewsAdmin from './reviews.js';
import discounts from './discounts.js';
import email from './email.js';
import branches from './branches.js';
import warehouses from './warehouses.js';
import * as ops from '../services/stock/ops.js';
import posAdmin from './pos.js';
import rxAdmin from './rx.js';
import inboxAdmin from './inbox.js';
import reports from './reports.js';
import clear from './clear.js';
import fbrAdmin from './fbr.js';
import authorityAdmin from './authority.js';
import taxAdmin from './tax.js';
import loyaltyAdmin from './loyalty.js';
import slotsAdmin from './slots.js';
import whatsappAdmin from './whatsapp.js';
import restaurantAdmin from './restaurant.js';
import appointmentsAdmin from './appointments.js';
import couriersAdmin from './couriers.js';
import paymentsAdmin from './payments.js';
import * as audit from '../../shared/services/store/audit.js';
import categories from './categories.js';
import appearance from './appearance.js';
import filters from './filters.js';
import importer from './import.js';
import migrateRoutes from './migrate.js';
import orders from './orders.js';
import overview from './overview.js';
import products from './products.js';
import uploads from './uploads.js';
import impersonate from './impersonate.js';
import { snapshot } from '../services/store/limits.js';

const app = new Hono();

app.use('*', requireBackOffice); // every admin route needs the owner's login, or a staff login that is allowed to do this
app.use('*', appOnly('GUARD_ADMIN_WRITES')); // ...and every change must come from the admin app

// What the signed-in person may do, for hiding what they could not use. The server checks again on every request.
app.get('/access', async (context) => {
  const owner = context.get('user').role === 'admin';
  return context.json({
    owner,
    permissions: owner ? ALL : context.get('permissions'),
    team: owner && (await getTeamMode(context.get('db'))).enabled,
  });
});
app.get('/subscription', (context) => context.json({ subscription: context.get('subscription') }));
// How much of the plan is used: { products: { limit, used }, categories: …, promotions: … }. Read-only: the limits are set by the service owner, outside the app.
app.get('/limits', async (context) => context.json({ limits: await snapshot(context.get('db')) }));
// Who did what: every change made by signed-in staff, newest first.
app.get('/activity', async (context) =>
  context.json(await audit.list(context.get('db'), context.req.query())),
);
app.route('/team', team);
app.route('/reviews', reviewsAdmin);
app.route('/marketing', marketingAdmin);
app.route('/products', products);
app.route('/categories', categories);
app.route('/branches', branches);
app.route('/warehouses', warehouses);
app.get('/products/:id/expiry', async (context) =>
  context.json({ has_expiry: await ops.hasExpiry(context.get('db'), context.req.param('id')) }),
);
app.put('/products/:id/expiry', async (context) =>
  context.json(
    await ops.setProductExpiry(
      context.get('db'),
      context.req.param('id'),
      !!(await context.req.json()).has_expiry,
    ),
  ),
);
app.route('/pos', posAdmin);
app.route('/rx', rxAdmin);
app.route('/inbox', inboxAdmin);
app.route('/reports', reports);
app.route('/fbr', fbrAdmin);
app.route('/authority', authorityAdmin);
app.route('/tax', taxAdmin);
app.route('/loyalty', loyaltyAdmin);
app.route('/slots', slotsAdmin);
app.route('/whatsapp', whatsappAdmin);
app.route('/restaurant', restaurantAdmin);
app.route('/appointments', appointmentsAdmin);
app.route('/couriers', couriersAdmin);
app.route('/payments', paymentsAdmin);
app.route('/discounts', discounts);
app.route('/filters', filters);
app.route('/appearance', appearance);
app.route('/orders', orders);
app.route('/import', importer);
app.route('/migrate', migrateRoutes);
app.route('/clear-data', clear);
app.route('/email', email);
app.route('/uploads', uploads);
app.route('/impersonate', impersonate);
app.route('/', overview); // /dashboard, /customers, /settings

export default app;
