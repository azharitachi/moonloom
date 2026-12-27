// Shopper: choose a service and a person, see free times, book, look at a booking, change its time or cancel it.
// Switched on by the service provider (Console); until then every call here answers 404.
import { Hono } from 'hono';
import { HttpError, notFound, readJson } from '../../shared/lib/http.js';
import { appOnly, clientIp } from '../../shared/middleware/appGuard.js';
import { requireAuth } from '../../shared/middleware/auth.js';
import * as availability from '../../shared/services/appointments/availability.js';
import * as booking from '../../shared/services/appointments/booking.js';
import { requireEnabled } from '../../shared/services/appointments/config.js';
import { announce } from '../../shared/services/appointments/notify.js';
import * as providers from '../../shared/services/appointments/providers.js';
import { samePhone } from '../../shared/services/orders/track.js';
import * as jazzcash from '../../shared/services/jazzcash/index.js';
import * as orders from '../../shared/repos/orderRepo.js';
import * as track from '../../shared/services/orders/track.js';
import { recordOptIn } from '../../shared/services/whatsapp/index.js';
import { orderGate } from '../services/orders/gate.js';

const app = new Hono();

// A booking is found by a signed-in owner, or by booking number plus phone (like tracking an order).
async function owned(context, config, id, query = {}) {
  const db = context.get('db');
  const row = await booking.findById(db, id);
  const user = context.get('user');
  if (row && user?.id && row.user_id === user.id) return row;
  if (!row || !query.number || !query.phone) throw notFound('We could not find that appointment.');
  const proof = await track.find(
    db,
    { number: query.number, phone: query.phone },
    clientIp(context),
  );
  if (proof.id !== row.order_id || !samePhone(row.phone, query.phone))
    throw notFound('We could not find that appointment.');
  return row;
}

// ---- choosing ----------------------------------------------------------------------------------------------------------
app.get('/', async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  return context.json({
    providerWord: config.providerWord,
    cancelHours: config.cancelHours,
    lateFeePercent: config.lateFeePercent,
    placeNote: config.placeNote,
    services: await providers.shopServices(db),
  });
});
app.get('/services/:id/providers', async (context) => {
  const db = context.get('db');
  await requireEnabled(db);
  return context.json(await providers.shopProviders(db, context.req.param('id')));
});
app.get('/times', async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const { providerId, productId } = context.req.query();
  return context.json(await availability.forShopper(db, config, { providerId, productId }));
});

// ---- booking -----------------------------------------------------------------------------------------------------------
app.post('/', appOnly('GUARD_ORDERS'), async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const body = await readJson(context);
  const ip = clientIp(context);
  await orderGate(db, context.env, body, ip);
  const result = await booking.book(db, config, body, { user: context.get('user'), ip });
  await recordOptIn(db, result.order.id, body.whatsappUpdates === true).catch(() => {});
  const row = await booking.findById(db, result.appointment.id);
  // an appointment paid online is announced once JazzCash confirms: see routes/payments.js
  if (row.payment_method !== 'jazzcash') announce(context, config, 'appointment_booked', row);
  const out = { number: row.order_number, id: row.id, paymentMethod: row.payment_method };
  if (row.payment_method === 'jazzcash')
    out.payment = await jazzcash.startPayment(db, await orders.findById(db, row.order_id), {
      origin: new URL(context.req.url).origin,
    }); // { form } the browser posts to JazzCash, or { error }
  return context.json(out, 201);
});

// ---- my bookings -------------------------------------------------------------------------------------------------------
app.get('/mine', requireAuth, async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  return context.json({ items: await booking.mine(db, config, context.get('user').id) });
});

// A guest finds a booking with its number and phone.
app.post('/lookup', appOnly('GUARD_ORDERS'), async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const body = await readJson(context);
  const order = await track.find(db, body, clientIp(context));
  const row = await booking.findByOrder(db, order.id);
  if (!row) throw new HttpError(404, 'That number is not an appointment.');
  return context.json({
    item: {
      ...booking.shape(row, config),
    },
    order: await track.publicOrder(db, order),
  });
});

app.get('/:id/times', async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const row = await owned(context, config, context.req.param('id'), context.req.query());
  return context.json(
    await availability.forShopper(db, config, {
      providerId: row.provider_id,
      productId: row.product_id,
    }),
  );
});

app.post('/:id/cancel', appOnly('GUARD_ORDERS'), async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const body = await readJson(context);
  const row = await owned(context, config, context.req.param('id'), body);
  const result = await booking.cancelByCustomer(db, config, row, body.reason);
  announce(
    context,
    config,
    'appointment_cancelled',
    row,
    result.fee
      ? 'A late cancellation fee applies, as shown when you booked.'
      : 'There is no charge for this cancellation.',
  );
  return context.json({ item: booking.shape(await booking.findById(db, row.id), config) });
});

app.post('/:id/move', appOnly('GUARD_ORDERS'), async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const body = await readJson(context);
  const row = await owned(context, config, context.req.param('id'), body);
  await booking.reschedule(db, config, row, body);
  const fresh = await booking.findById(db, row.id);
  announce(context, config, 'appointment_rescheduled', fresh);
  return context.json({ item: booking.shape(fresh, config) });
});

// One booking, for its page (signed in, or number and phone in the query).
app.get('/:id', async (context) => {
  const db = context.get('db');
  const config = await requireEnabled(db);
  const row = await owned(context, config, context.req.param('id'), context.req.query());
  const payable = ['bank_transfer', 'jazzcash'].includes(row.payment_method);
  return context.json({
    item: {
      ...booking.shape(row, config),
    },
    phone: row.phone,
    order: payable ? await track.publicOrder(db, await orders.findById(db, row.order_id)) : null,
  });
});

export default app;
