// What branch staff can do: handle THEIR branch's orders and keep THEIR branch's stock. Nothing else.
import { Hono } from 'hono';
import { appOnly } from '../../../shared/middleware/appGuard.js';
import { requireAuth } from '../../../shared/middleware/auth.js';
import { badRequest, notFound } from '../../../shared/lib/http.js';
import * as orders from '../../../shared/repos/orderRepo.js';
import { queueEmail } from '../../../shared/services/email/index.js';
import * as index from '../../../shared/services/fulfilment/index.js';
import { branchOf } from '../../services/fulfilment/staff.js';
import * as courier from '../../services/courier/index.js';
import { changeStatus, setTracking } from '../../../shared/services/orders/index.js';
import { CARRIERS } from '../../../shared/services/orders/tracking.js';

const app = new Hono();
app.use('*', requireAuth);
app.use('*', appOnly('GUARD_ADMIN_WRITES'));
app.use('*', async (count, next) => {
  count.set('branch', await branchOf(count.get('db'), count.get('user')));
  await next();
});

// Staff may confirm, hand over (shipped / ready for pickup), complete or cancel. Returns are the owner's job.
const ALLOWED = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];

app.get('/me', (context) =>
  context.json({
    branch: index.publicBranch(context.get('branch')),
    user: context.get('user'),
    carriers: CARRIERS,
  }),
);

app.get('/orders', async (context) => {
  const query = context.req.query();
  return context.json(
    await orders.listAll(context.get('db'), {
      status: query.status || undefined,
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(50, Number(query.limit) || 20),
      branchId: context.get('branch').id,
      noWalkin: true,
    }),
  );
});

async function mine(context) {
  const order = await orders.findById(context.get('db'), context.req.param('id'));
  if (
    !order ||
    order.fulfilment?.branch_id !== context.get('branch').id ||
    order.fulfilment?.method === 'walkin'
  )
    throw notFound('Order not found'); // another branch's order looks like it does not exist
  return order;
}
app.get('/orders/:id', async (context) => context.json({ order: await mine(context) }));
app.patch('/orders/:id/status', async (context) => {
  const before = await mine(context);
  const { status, tracking } = await context.req.json();
  if (!ALLOWED.includes(status)) throw badRequest('You cannot set that status');
  const order = await changeStatus(context.get('db'), before.id, status, tracking);
  if (before.status !== order.status) queueEmail(context, 'order_status', { order });
  return context.json({ order });
});
app.patch('/orders/:id/tracking', async (context) => {
  await mine(context);
  const { tracking, notify } = await context.req.json();
  const order = await setTracking(context.get('db'), context.req.param('id'), tracking);
  if (notify && order.tracking) queueEmail(context, 'tracking_update', { order });
  return context.json({ order });
});

// Couriers for this branch's delivery orders: the same booking as the owner's, only for orders that are this branch's own.
const notify = (item) => (order) => queueEmail(item, 'order_status', { order });
app.get('/couriers', async (context) =>
  context.json({ couriers: await courier.available(context.get('db')) }),
);
app.post('/orders/:id/ship', async (context) => {
  const order = await mine(context);
  if (order.fulfilment?.method === 'pickup')
    throw badRequest('A pickup order is handed to the customer, not to a courier.');
  const book = await courier.book(
    context.get('db'),
    order.id,
    await context.req.json().catch(() => ({})),
  );
  queueEmail(context, 'order_status', { order: book.order });
  return context.json(book, 201);
});
// A booking belongs to an order: it is the branch's only when the order is.
async function myShipment(context) {
  const row = await context
    .get('db')
    .first('SELECT order_id FROM order_shipments WHERE id = ?', [context.req.param('id')]);
  if (!row) throw notFound('Booking not found');
  const order = await orders.findById(context.get('db'), row.order_id);
  if (!order || order.fulfilment?.branch_id !== context.get('branch').id)
    throw notFound('Booking not found');
}
app.post('/shipments/:id/cancel', async (context) => {
  await myShipment(context);
  return context.json(await courier.cancelShipment(context.get('db'), context.req.param('id')));
});
app.post('/shipments/:id/advance', async (context) => {
  await myShipment(context);
  const { status } = await context.req.json().catch(() => ({}));
  return context.json(
    await courier.advance(context.get('db'), context.req.param('id'), status, {
      notify: notify(context),
    }),
  );
});
app.post('/shipments/:id/receive-return', async (context) => {
  await myShipment(context);
  return context.json(
    await courier.receiveReturn(context.get('db'), context.req.param('id'), {
      notify: notify(context),
    }),
  );
});

app.get('/stock', async (context) => {
  const query = context.req.query();
  return context.json(
    await index.stockPage(context.get('db'), context.get('branch').id, {
      q: query.q || '',
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(100, Number(query.limit) || 30),
    }),
  );
});
app.put('/stock', async (context) =>
  context.json(
    await index.setStock(
      context.get('db'),
      context.get('branch').id,
      (await context.req.json()).items,
      context.get('user'),
    ),
  ),
);

export default app;
