// Shopper: place an order, see their orders, track one, send a return, upload a payment proof, pay online.
import { Hono } from 'hono';
import { badRequest } from '../../shared/lib/http.js';
import { appOnly, clientIp } from '../../shared/middleware/appGuard.js';
import { requireAuth } from '../../shared/middleware/auth.js';
import * as orders from '../../shared/repos/orderRepo.js';
import { queueBranchOrder, queueEmail } from '../../shared/services/email/index.js';
import * as returns from '../../shared/services/orders/returns.js';
import * as settingsRepo from '../../shared/repos/settingsRepo.js';
import * as orderService from '../../shared/services/orders/index.js';
import { orderGate } from '../services/orders/gate.js';
import * as appointmentsConfig from '../../shared/services/appointments/config.js';
import * as track from '../../shared/services/orders/track.js';
import { saveReturnFile } from '../services/orders/returnFiles.js';
import * as payment from '../../shared/services/orders/payment.js';
import * as jazzcash from '../../shared/services/jazzcash/index.js';
import * as restaurant from '../../shared/services/restaurant/index.js';
import { recordOptIn } from '../../shared/services/whatsapp/index.js';

const app = new Hono();

// Guest, logged-in, or "create account at checkout" orders all come through here.
// Orders must come from the store app (GUARD_ORDERS), pass the hourly limit and the optional CAPTCHA.
app.post('/', appOnly('GUARD_ORDERS'), async (context) => {
  const body = await context.req.json();
  const ip = clientIp(context);
  await appointmentsConfig.assertShopOpen(context.get('db')); // a store that only takes bookings sells nothing else
  await restaurant.assertOpen(context.get('db')); // a restaurant whose kitchen is closed takes no orders
  await orderGate(context.get('db'), context.env, body, ip);
  const result = await orderService.placeOrder(
    context.get('db'),
    context.env,
    body,
    context.get('user'),
    ip,
  );
  if (result.user) queueEmail(context, 'welcome', { user: result.user });
  const placed = await orders.findById(context.get('db'), result.order.id);
  await recordOptIn(context.get('db'), placed.id, body.whatsappUpdates === true).catch(() => {}); // "Send me order updates on WhatsApp"
  // An order paid online is announced (shopper email, branch) only once JazzCash confirms the payment: see routes/payments.js
  if (placed.payment_method !== 'jazzcash') {
    queueEmail(context, 'order_placed', { order: placed });
    queueBranchOrder(context, placed); // the branch that will handle it hears about it too
  } else
    result.payment = await jazzcash.startPayment(context.get('db'), placed, {
      origin: new URL(context.req.url).origin,
    }); // { form } the browser posts to JazzCash, or { error }
  delete result.branch; // the shopper only needs the public parts, which are in order.fulfilment
  return context.json(result, 201);
});

app.get('/mine', requireAuth, async (context) => {
  const db = context.get('db');
  const [items, settings] = await Promise.all([
    orders.listForUser(db, context.get('user').id),
    settingsRepo.getAll(db),
  ]);
  for (const item of items) item.return_info = returns.eligibility(item, settings); // { ok, until, reason } so the page can show or hide "Return"
  return context.json({ items, reasons: returns.RETURN_REASONS });
});

// Order tracking for guests: order number + phone. Guarded like order placement (comes from the store app, wrong guesses are limited).
app.post('/track', appOnly('GUARD_ORDERS'), async (context) =>
  context.json(await track.track(context.get('db'), await context.req.json(), clientIp(context))),
);

// A guest asks to return items (photos/videos are uploaded first with /track/uploads).
app.post('/track/return', appOnly('GUARD_ORDERS'), async (context) => {
  const requestReturn = await track.requestReturn(
    context.get('db'),
    await context.req.json(),
    clientIp(context),
  );
  queueEmail(context, 'return_requested', { order: requestReturn.order, ret: requestReturn.ret });
  return context.json(
    { order: await track.publicOrder(context.get('db'), requestReturn.order) },
    201,
  );
});
app.post('/track/uploads', appOnly('GUARD_ORDERS'), async (context) => {
  const form = await context.req.formData();
  await track.find(
    context.get('db'),
    { number: form.get('number'), phone: form.get('phone') },
    clientIp(context),
  ); // only someone who can prove the order is theirs may upload
  return context.json(await saveReturnFile(context.env, form.get('file')), 201);
});

// The shopper sends a picture of their bank transfer or JazzCash receipt (order number + phone prove the order is theirs).
app.post('/payment-proof', appOnly('GUARD_ORDERS'), async (context) => {
  const form = await context.req.formData();
  const order = await track.find(
    context.get('db'),
    { number: form.get('number'), phone: form.get('phone') },
    clientIp(context),
  );
  await payment.submitProof(context.get('db'), context.env, order, form);
  return context.json(
    {
      order: await track.publicOrder(
        context.get('db'),
        await orders.findById(context.get('db'), order.id),
      ),
    },
    201,
  );
});

// "Pay now": a new or still-open JazzCash link for an order the shopper can prove is theirs (order number + phone).
app.post('/pay', appOnly('GUARD_ORDERS'), async (context) => {
  const data = await context.req.json();
  const order = await track.find(
    context.get('db'),
    { number: data.number, phone: data.phone },
    clientIp(context),
  );
  if (order.payment_method !== 'jazzcash') throw badRequest('This order is not paid online.');
  if (['cancelled', 'returned'].includes(order.status))
    throw badRequest('This order was cancelled.');
  const state = await jazzcash.stateOf(context.get('db'), order);
  if (state === 'paid') return context.json({ paid: true });
  if (data.check) return context.json({ paid: false, failed: state === 'failed' });
  return context.json(
    await jazzcash.startPayment(context.get('db'), order, {
      origin: new URL(context.req.url).origin,
    }),
  );
});

export default app;
