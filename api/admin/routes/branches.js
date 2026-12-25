// Admin: branches, their stock and their staff.
import { Hono } from 'hono';
import { badRequest, notFound } from '../../shared/lib/http.js';
import * as index from '../../shared/services/fulfilment/index.js';
import { trackingOn } from '../../shared/services/stock/ledger.js';
import * as staff from '../services/fulfilment/staff.js';

const app = new Hono();

// Branches exist only for stores that have them turned on (by the service owner).
app.get('/', async (context) => {
  const db = context.get('db');
  const snap = await index.snapshot(db);
  if (!snap.enabled) return context.json({ ...snap, items: [] });
  const items = await index.listAll(db);
  const open = new Map(
    (
      await db.all(
        "SELECT f.branch_id AS id, COUNT(*) AS n FROM order_fulfilment f JOIN orders o ON o.id = f.order_id WHERE o.status IN ('pending', 'confirmed', 'shipped') GROUP BY f.branch_id",
      )
    ).map((item) => [item.id, Number(item.n)]),
  );
  const units = new Map(
    (
      await db.all(
        'SELECT branch_id AS id, COALESCE(SUM(stock), 0) AS n FROM branch_stock GROUP BY branch_id',
      )
    ).map((item) => [item.id, Number(item.n)]),
  );
  const people = new Map(
    (
      await db.all('SELECT branch_id AS id, COUNT(*) AS n FROM branch_staff GROUP BY branch_id')
    ).map((item) => [item.id, Number(item.n)]),
  );
  return context.json({
    ...snap,
    items: items.map((item) => ({
      ...item,
      delivers: !!item.delivers,
      pickup: !!item.pickup,
      is_active: !!item.is_active,
      open_orders: open.get(item.id) || 0,
      units: units.get(item.id) || 0,
      staff: people.get(item.id) || 0,
    })),
  });
});

app.use('*', async (item, next) => {
  await index.requireEnabled(item.get('db'));
  await next();
});

// A store with only branches switches stock tracking on here (receipts, counts, write-offs, expiry and the history). It stays on.
app.put('/stock-tracking', async (context) => {
  const db = context.get('db');
  await db.run(
    "INSERT INTO settings (key, value) VALUES ('stock_tracking', '1') ON CONFLICT(key) DO UPDATE SET value = '1'",
  );
  return context.json({ stock: await trackingOn(db) });
});
app.post('/', async (context) => {
  const body = await context.req.json();
  const branch = await index.createBranch(context.get('db'), body, { takeStock: !!body.takeStock });
  return context.json({ branch }, 201);
});
app.put('/:id', async (context) =>
  context.json({
    branch: await index.updateBranch(
      context.get('db'),
      context.req.param('id'),
      await context.req.json(),
    ),
  }),
);
app.delete('/:id', async (context) => {
  await index.deleteBranch(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});

app.get('/:id/stock', async (context) => {
  const query = context.req.query();
  if (!(await index.findBranch(context.get('db'), context.req.param('id'))))
    throw notFound('Branch not found');
  return context.json(
    await index.stockPage(context.get('db'), context.req.param('id'), {
      q: query.q || '',
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(100, Number(query.limit) || 30),
    }),
  );
});
app.put('/:id/stock', async (context) =>
  context.json(
    await index.setStock(
      context.get('db'),
      context.req.param('id'),
      (await context.req.json()).items,
      context.get('user'),
    ),
  ),
);

app.get('/:id/staff', async (context) =>
  context.json({ items: await staff.listStaff(context.get('db'), context.req.param('id')) }),
);
app.post('/:id/staff', async (context) =>
  context.json(
    {
      user: await staff.createStaff(
        context.get('db'),
        context.req.param('id'),
        await context.req.json(),
      ),
    },
    201,
  ),
);
app.delete('/:id/staff/:uid', async (context) => {
  await staff.removeStaff(context.get('db'), context.req.param('id'), context.req.param('uid'));
  return context.json({ ok: true });
});
app.post('/:id/staff/:uid/password', async (context) => {
  const { password } = await context.req.json();
  if (!password) throw badRequest('Enter the new password');
  await staff.resetStaffPassword(
    context.get('db'),
    context.req.param('id'),
    context.req.param('uid'),
    password,
  );
  return context.json({ ok: true });
});

export default app;
