// Admin: warehouses and their staff.
import { Hono } from 'hono';
import { badRequest } from '../../shared/lib/http.js';
import * as warehouses from '../services/stock/warehouses.js';

const app = new Hono();

// Warehouses exist only for stores that have them turned on (by the service owner).
app.get('/', async (context) => {
  const db = context.get('db');
  const snap = await warehouses.snapshot(db);
  return context.json({ ...snap, items: snap.enabled ? await warehouses.list(db) : [] });
});
app.use('*', async (item, next) => {
  await warehouses.requireEnabled(item.get('db'));
  await next();
});
app.post('/', async (context) =>
  context.json(
    { warehouse: await warehouses.create(context.get('db'), await context.req.json()) },
    201,
  ),
);
app.put('/:id', async (context) =>
  context.json({
    warehouse: await warehouses.update(
      context.get('db'),
      context.req.param('id'),
      await context.req.json(),
    ),
  }),
);
app.delete('/:id', async (context) => {
  await warehouses.remove(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});
app.get('/:id/staff', async (context) =>
  context.json({ items: await warehouses.listStaff(context.get('db'), context.req.param('id')) }),
);
app.post('/:id/staff', async (context) =>
  context.json(
    {
      user: await warehouses.createStaff(
        context.get('db'),
        context.req.param('id'),
        await context.req.json(),
      ),
    },
    201,
  ),
);
app.delete('/:id/staff/:uid', async (context) => {
  await warehouses.removeStaff(
    context.get('db'),
    context.req.param('id'),
    context.req.param('uid'),
  );
  return context.json({ ok: true });
});
app.post('/:id/staff/:uid/password', async (context) => {
  const { password } = await context.req.json();
  if (!password) throw badRequest('Enter the new password');
  await warehouses.resetStaffPassword(
    context.get('db'),
    context.req.param('id'),
    context.req.param('uid'),
    password,
  );
  return context.json({ ok: true });
});
export default app;
