// Admin: orders, shipping, tracking and payment proofs.
import { Hono } from 'hono';
import { notFound } from '../../shared/lib/http.js';
import * as orders from '../../shared/repos/orderRepo.js';
import { queueBranchOrder, queueEmail } from '../../shared/services/email/index.js';
import { reassign } from '../../shared/services/fulfilment/index.js';
import { changeStatus, setTracking } from '../../shared/services/orders/index.js';
import { decide, recordReturn, RETURN_REASONS } from '../../shared/services/orders/returns.js';
import { CARRIERS } from '../../shared/services/orders/tracking.js';
import * as courier from '../services/courier/index.js';
import * as payment from '../../shared/services/orders/payment.js';

const app = new Hono();

app.get('/', async (context) => {
  const query = context.req.query();
  return context.json(
    await orders.listAll(context.get('db'), {
      status: query.status || undefined,
      branchId: query.branch || undefined,
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(50, Number(query.limit) || 20),
    }),
  );
});

// Move an order that is not shipped yet to another branch (stock moves with it).
app.patch('/:id/branch', async (context) => {
  const order = await orders.findById(context.get('db'), context.req.param('id'));
  if (!order) throw notFound('Order not found');
  const { branchId } = await context.req.json();
  await reassign(context.get('db'), order, String(branchId || ''));
  const moved = await orders.findById(context.get('db'), order.id);
  if (moved.fulfilment?.branch_id !== order.fulfilment?.branch_id) queueBranchOrder(context, moved);
  return context.json({ order: moved });
});

app.get('/carriers', (context) => context.json({ carriers: CARRIERS, reasons: RETURN_REASONS }));

// Book one parcel with a courier (the order becomes "shipped" with the courier's tracking number).
app.post('/ship-bulk', async (context) => {
  const data = await context.req.json();
  const ids = (Array.isArray(data.ids) ? data.ids : []).map(String).slice(0, 50);
  const done = [];
  const failed = [];
  for (const id of ids) {
    try {
      const book = await courier.book(context.get('db'), id, { courier: data.courier });
      queueEmail(context, 'order_status', { order: book.order });
      done.push(id);
    } catch (error) {
      const object = await orders.findById(context.get('db'), id).catch(() => null);
      failed.push({ id, order_number: object?.order_number || id, error: error.message });
    }
  }
  return context.json({ done, failed });
});

app.get('/:id', async (context) => {
  const order = await orders.findById(context.get('db'), context.req.param('id'));
  if (!order) throw notFound('Order not found');
  return context.json({
    order,
    customer_rto: await courier.rtoCount(context.get('db'), order.phone),
  });
});

app.post('/:id/ship', async (context) => {
  const book = await courier.book(
    context.get('db'),
    context.req.param('id'),
    await context.req.json(),
  );
  queueEmail(context, 'order_status', { order: book.order });
  return context.json(book, 201);
});

// Payment (bank transfer): look at the proof, mark paid, or ask for a better one.
app.get('/:id/payment/:proof/file', async (context) =>
  payment.proofFile(
    context.get('db'),
    context.env,
    context.req.param('id'),
    context.req.param('proof'),
  ),
);
const orderOr404 = async (context) => {
  const byId = await orders.findById(context.get('db'), context.req.param('id'));
  if (!byId) throw notFound('Order not found');
  return byId;
};
app.post('/:id/payment/paid', async (context) => {
  const currentOrderOr404 = await orderOr404(context);
  const value = await context.req.json().catch(() => ({}));
  await payment.markPaid(context.get('db'), currentOrderOr404, {
    ...value,
    proofId: value.proofId || undefined,
    by: context.get('user')?.email || 'Admin',
  });
  return context.json({ order: await orders.findById(context.get('db'), currentOrderOr404.id) });
});
app.post('/:id/payment/reject', async (context) => {
  const currentOrderOr404 = await orderOr404(context);
  const data = await context.req.json();
  await payment.rejectProof(
    context.get('db'),
    currentOrderOr404,
    String(data.proofId || ''),
    data.reason,
  );
  return context.json({ order: await orders.findById(context.get('db'), currentOrderOr404.id) });
});
app.post('/:id/payment/undo', async (context) => {
  const currentOrderOr404 = await orderOr404(context);
  await payment.undoPaid(context.get('db'), currentOrderOr404);
  return context.json({ order: await orders.findById(context.get('db'), currentOrderOr404.id) });
});

app.patch('/:id/status', async (context) => {
  const { status, tracking } = await context.req.json();
  const before = await orders.findById(context.get('db'), context.req.param('id'));
  const order = await changeStatus(context.get('db'), context.req.param('id'), status, tracking);
  if (before && before.status !== order.status) queueEmail(context, 'order_status', { order });
  return context.json({ order });
});

// Tracking added or corrected after shipping. `notify` sends the customer a "tracking update" email.
app.patch('/:id/tracking', async (context) => {
  const { tracking, notify } = await context.req.json();
  const order = await setTracking(context.get('db'), context.req.param('id'), tracking);
  if (notify && order.tracking) queueEmail(context, 'tracking_update', { order });
  return context.json({ order });
});

// Returns. "Mark as returned": the seller records what came back (stock + refund) in one step.
app.post('/:id/returns', async (context) => {
  const currentRecordReturn = await recordReturn(
    context.get('db'),
    context.req.param('id'),
    await context.req.json(),
  );
  queueEmail(context, 'return_received', {
    order: currentRecordReturn.order,
    ret: currentRecordReturn.ret,
  });
  return context.json(currentRecordReturn, 201);
});
// action: approve | reject | receive
app.patch('/returns/:rid', async (context) => {
  const body = await context.req.json();
  const currentDecide = await decide(context.get('db'), context.req.param('rid'), body);
  const key = { approve: 'return_approved', reject: 'return_rejected', receive: 'return_received' }[
    body.action
  ];
  queueEmail(context, key, { order: currentDecide.order, ret: currentDecide.ret });
  return context.json(currentDecide);
});

export default app;
