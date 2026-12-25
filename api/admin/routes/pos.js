// Owner: cashier logins, the till's settings and what the tills have taken.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as pos from '../../shared/services/pos/index.js';
import * as admin from '../services/pos/admin.js';

const app = new Hono();
app.get('/', async (context) => {
  const db = context.get('db');
  const mode = await pos.getPosMode(db);
  if (!mode.enabled)
    return context.json({
      enabled: false,
      branches: mode.branches,
      limit: mode.max,
      used: 0,
      cashiers: [],
      settings: null,
    });
  const cashiers = await admin.listCashiers(db);
  return context.json({
    enabled: true,
    branches: true,
    limit: mode.max,
    used: cashiers.length,
    cashiers,
    settings: (({ _hash, ...text }) => text)(await pos.getSettings(db)),
  });
});

app.use('*', async (item, next) => {
  await pos.requirePos(item.get('db'));
  await next();
});

app.put('/settings', async (context) =>
  context.json({ settings: await pos.saveSettings(context.get('db'), await readJson(context)) }),
);
app.get('/discount-rules', async (context) =>
  context.json({ rules: await pos.listRules(context.get('db')) }),
);
app.get('/discount-rules/search', async (context) =>
  context.json({ items: await pos.searchForRules(context.get('db'), context.req.query('q')) }),
);
app.put('/discount-rules/:productId', async (context) => {
  const body = await readJson(context);
  await pos.setRule(context.get('db'), context.req.param('productId'), body.max_pct);
  return context.json({ rules: await pos.listRules(context.get('db')) });
});
app.post('/cashiers', async (context) =>
  context.json(
    { cashier: await admin.createCashier(context.get('db'), await readJson(context)) },
    201,
  ),
);
app.put('/cashiers/:id', async (context) =>
  context.json({
    cashier: await admin.updateCashier(
      context.get('db'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.delete('/cashiers/:id', async (context) => {
  await admin.removeCashier(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});
app.post('/cashiers/:id/password', async (context) => {
  await admin.resetCashierPassword(
    context.get('db'),
    context.req.param('id'),
    (await readJson(context)).password,
  );
  return context.json({ ok: true });
});

app.get('/report', async (context) => {
  const query = context.req.query();
  return context.json(
    await admin.report(context.get('db'), {
      from: query.from,
      to: query.to,
      branchId: query.branch || undefined,
      tz: query.tz === undefined ? 300 : Number(query.tz),
      shiftPage: query.shift_page,
    }),
  );
});
app.post('/shifts/:id/close', async (context) =>
  context.json({
    shift: await pos.closeShiftById(
      context.get('db'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.get('/sales/:id', async (context) =>
  context.json({ receipt: await pos.receipt(context.get('db'), context.req.param('id')) }),
);

export default app;
