// Owner: pharmacist logins.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as rx from '../../shared/services/rx/index.js';

const app = new Hono();
app.get('/', async (context) => {
  const mode = await rx.getRxMode(context.get('db'));
  return context.json({
    enabled: mode.enabled,
    pharmacists: mode.enabled ? await rx.listPharmacists(context.get('db')) : [],
  });
});
app.use('*', async (item, next) => {
  await rx.requireRx(item.get('db'));
  await next();
});
app.post('/pharmacists', async (context) =>
  context.json(
    { pharmacist: await rx.createPharmacist(context.get('db'), await readJson(context)) },
    201,
  ),
);
app.put('/pharmacists/:id', async (context) =>
  context.json({
    pharmacist: await rx.updatePharmacist(
      context.get('db'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.delete('/pharmacists/:id', async (context) => {
  await rx.removePharmacist(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});
app.post('/pharmacists/:id/password', async (context) => {
  await rx.resetPharmacistPassword(
    context.get('db'),
    context.req.param('id'),
    (await readJson(context)).password,
  );
  return context.json({ ok: true });
});

export default app;
