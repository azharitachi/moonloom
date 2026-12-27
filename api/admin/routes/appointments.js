// Appointments for the store team: the day's calendar, the list, booking for a walk-in, cancelling, who came, providers and services.
// Switched on by the service provider (Console); until then every call here answers 404.
import { Hono } from 'hono';
import { clientIp } from '../../shared/middleware/appGuard.js';
import { readJson } from '../../shared/lib/http.js';
import * as admin from '../../shared/services/appointments/admin.js';
import * as booking from '../../shared/services/appointments/booking.js';
import { requireEnabled, saveConfig } from '../../shared/services/appointments/config.js';
import * as providers from '../../shared/services/appointments/providers.js';
import { localNow } from '../../shared/services/appointments/time.js';
import { announce } from '../../shared/services/appointments/notify.js';

const app = new Hono();

const today = (config) => localNow(config.timezone).day;
const setup = async (db) => {
  const config = await requireEnabled(db);
  return { config, today: today(config) };
};

app.get('/', async (context) => {
  const db = context.get('db');
  const { config, today: day } = await setup(db);
  return context.json({ config, today: day, summary: await admin.summary(db, config) });
});
app.put('/', async (context) => {
  const db = context.get('db');
  const config = await saveConfig(db, await readJson(context));
  return context.json({ config, today: today(config) });
});

app.get('/day/:day', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  return context.json(await admin.dayView(db, config, context.req.param('day')));
});
app.get('/list', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  return context.json({ items: await admin.list(db, config, context.req.query()) });
});
app.get('/item/:id', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const item = await admin.detail(db, config, context.req.param('id'));
  return item ? context.json(item) : context.json({ error: 'Not found' }, 404);
});

// What a customer can still pick (for booking or moving): days and free start times of one provider for one service.
app.get('/times', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const { providerId, productId, ignore = '' } = context.req.query();
  const { offer, freeTimes } = await import('../../shared/services/appointments/availability.js');
  const { addDays } = await import('../../shared/services/appointments/time.js');
  const found = await offer(db, providerId, productId);
  if (!found) return context.json({ error: 'That service is not offered by this person' }, 404);
  const first = today(config);
  return context.json({
    price: found.price,
    duration: found.minutes,
    days: await freeTimes(db, config, {
      providerId,
      minutes: found.minutes,
      from: first,
      to: addDays(first, config.daysAhead - 1),
      ignore: ignore || null,
      lead: false,
    }),
  });
});

// Book for a customer who phoned or walked in.
app.post('/book', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const result = await booking.book(db, config, await readJson(context), {
    store: true,
    ip: clientIp(context),
  });
  const row = await booking.findById(db, result.appointment.id);
  announce(context, config, 'appointment_booked', row);
  return context.json({ id: result.appointment.id, number: result.order.order_number }, 201);
});

app.post('/item/:id/cancel', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const row = await booking.requireOne(db, context.req.param('id'));
  const body = await readJson(context);
  await booking.cancelByStore(db, config, row, body.reason);
  announce(
    context,
    config,
    'appointment_cancelled',
    row,
    body.reason ? `Reason: ${String(body.reason).slice(0, 200)}` : 'We are sorry for the trouble.',
  );
  return context.json(await admin.detail(db, config, row.id));
});

// status: completed (visited) | no_show (did not come) | booked (undo)
app.post('/item/:id/status', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const row = await booking.requireOne(db, context.req.param('id'));
  await booking.mark(db, config, row, String((await readJson(context)).status));
  return context.json(await admin.detail(db, config, row.id));
});

app.post('/item/:id/move', async (context) => {
  const db = context.get('db');
  const { config } = await setup(db);
  const row = await booking.requireOne(db, context.req.param('id'));
  await booking.reschedule(db, config, row, await readJson(context), { store: true });
  announce(context, config, 'appointment_rescheduled', await booking.findById(db, row.id));
  return context.json(await admin.detail(db, config, row.id));
});

// ---- services and providers ----------------------------------------------------------------------------------------
app.get('/services', async (context) => {
  await setup(context.get('db'));
  return context.json({ items: await providers.adminServices(context.get('db')) });
});
app.put('/services/:id', async (context) => {
  const db = context.get('db');
  await setup(db);
  await providers.saveService(db, context.req.param('id'), await readJson(context));
  return context.json({ items: await providers.adminServices(db) });
});

app.get('/providers', async (context) => {
  const db = context.get('db');
  const { today: day } = await setup(db);
  return context.json({ items: await providers.adminProviders(db, day) });
});
app.post('/providers', async (context) => {
  const db = context.get('db');
  await setup(db);
  return context.json(await providers.saveProvider(db, null, await readJson(context)), 201);
});
app.put('/providers/:id', async (context) => {
  const db = context.get('db');
  await setup(db);
  return context.json(
    await providers.saveProvider(db, context.req.param('id'), await readJson(context)),
  );
});
app.delete('/providers/:id', async (context) => {
  const db = context.get('db');
  await setup(db);
  return context.json(await providers.removeProvider(db, context.req.param('id')));
});
app.post('/providers/:id/off', async (context) => {
  const db = context.get('db');
  await setup(db);
  await providers.addOff(db, context.req.param('id'), await readJson(context));
  return context.json(await providers.getProvider(db, context.req.param('id')), 201);
});
app.delete('/providers/:id/off/:offId', async (context) => {
  const db = context.get('db');
  await setup(db);
  await providers.removeOff(db, context.req.param('id'), context.req.param('offId'));
  return context.json(await providers.getProvider(db, context.req.param('id')));
});

export default app;
