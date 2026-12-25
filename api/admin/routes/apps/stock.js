// Stock for everyone who handles it: the owner, branch managers and warehouse staff. Each sees only their own place; the owner sees all.
import { Hono } from 'hono';
import { appOnly } from '../../../shared/middleware/appGuard.js';
import { requireAuth } from '../../../shared/middleware/auth.js';
import { forbidden } from '../../../shared/lib/http.js';
import { branchOf } from '../../services/fulfilment/staff.js';
import * as ledger from '../../../shared/services/stock/ledger.js';
import * as warehouses from '../../services/stock/warehouses.js';
import * as ops from '../../services/stock/ops.js';
import * as tr from '../../services/stock/transfers.js';
import * as rep from '../../services/stock/reports.js';
import uploads from '../uploads.js';

const app = new Hono();
app.use('*', requireAuth);
app.use('*', appOnly('GUARD_ADMIN_WRITES'));
app.use('*', async (count, next) => {
  const db = count.get('db');
  const user = count.get('user');
  await warehouses.requireTracking(db);
  if (user.role === 'admin') count.set('actor', { role: 'admin', user, loc: null });
  else if (user.role === 'branch') {
    const branch = await branchOf(db, user);
    count.set('actor', {
      role: 'branch',
      user,
      loc: { type: 'branch', id: branch.id, name: branch.name },
    });
  } else if (user.role === 'warehouse') {
    const warehouse = await warehouses.warehouseOf(db, user);
    count.set('actor', {
      role: 'warehouse',
      user,
      loc: { type: 'warehouse', id: warehouse.id, name: warehouse.name },
    });
  } else throw forbidden('Not allowed');
  await next();
});
const actor = (item) => item.get('actor');
const page = (query) => ({
  page: Math.max(1, Number(query.page) || 1),
  limit: Math.min(100, Number(query.limit) || 30),
});
// the place a request is about: staff always get their own, the owner names one
const place = (item, scope) =>
  actor(item).loc
    ? { type: actor(item).loc.type, id: actor(item).loc.id }
    : { type: scope.loc_type, id: scope.loc_id };

app.get('/me', async (context) => {
  const db = context.get('db');
  const currentActor = actor(context);
  return context.json({
    role: currentActor.role,
    loc: currentActor.loc,
    settings: await warehouses.getSettings(db),
    warehouses: (await ledger.warehouseMode(db)).enabled, // without warehouses the branches receive from suppliers and there are no transfers
    open_transfers: await tr.openCount(db, currentActor),
    pending_writeoffs:
      currentActor.role === 'admin'
        ? Number(
            (await db.first("SELECT COUNT(*) AS n FROM stock_adjustments WHERE status = 'pending'"))
              ?.n || 0,
          )
        : 0,
    // waiting write-offs per place, so the tab counts what is behind it and the Place list shows where the rest are
    pending_by_place:
      currentActor.role === 'admin'
        ? Object.fromEntries(
            (
              await db.all(
                "SELECT loc_id, COUNT(*) AS n FROM stock_adjustments WHERE status = 'pending' GROUP BY loc_id",
              )
            ).map((item) => [item.loc_id, Number(item.n) || 0]),
          )
        : undefined,
    locations: await ledger.allLocations(db), // the forms need them for every role: a branch asks a warehouse, a warehouse sends to a branch
  });
});
// where stock can come from / go to, for the forms
app.get('/locations', async (context) =>
  context.json({ items: await ledger.allLocations(context.get('db')) }),
);

app.get('/stock', async (context) => {
  const query = context.req.query();
  const loc = await ops.useLocation(
    context.get('db'),
    actor(context),
    place(context, query).type,
    place(context, query).id,
  );
  return context.json({
    loc,
    ...(await ops.stockPage(context.get('db'), loc, {
      q: query.q || '',
      low: query.low === '1',
      ...page(query),
    })),
  });
});
app.get('/items', async (context) => {
  const query = context.req.query();
  const loc = await ops.useLocation(
    context.get('db'),
    actor(context),
    place(context, query).type,
    place(context, query).id,
  );
  return context.json(
    await ops.findItems(context.get('db'), loc, query.q || '', {
      page: query.page,
      limit: query.limit,
    }),
  );
});
app.get('/batches', async (context) => {
  const query = context.req.query();
  const loc = await ops.useLocation(
    context.get('db'),
    actor(context),
    place(context, query).type,
    place(context, query).id,
  );
  return context.json({
    items: await ops.batchesOf(context.get('db'), loc, String(query.variant_id || '')),
  });
});
app.put('/levels', async (context) => {
  const data = await context.req.json();
  const currentPlace = place(context, data);
  return context.json(
    await ops.saveLevels(context.get('db'), actor(context), {
      ...data,
      loc_type: currentPlace.type,
      loc_id: currentPlace.id,
    }),
  );
});
app.get('/suggestions', async (context) => {
  const currentPlace = place(context, context.req.query());
  return context.json(
    await ops.suggestions(context.get('db'), actor(context), {
      loc_type: currentPlace.type,
      loc_id: currentPlace.id,
    }),
  );
});
app.get('/movements', async (context) =>
  context.json(await ops.movements(context.get('db'), actor(context), context.req.query())),
);

app.get('/receipts', async (context) =>
  context.json(
    await ops.listReceipts(context.get('db'), actor(context), {
      ...context.req.query(),
      ...page(context.req.query()),
    }),
  ),
);
app.post('/receipts', async (context) => {
  const data = await context.req.json();
  const currentPlace = place(context, data);
  return context.json(
    await ops.receive(context.get('db'), actor(context), {
      ...data,
      loc_type: currentPlace.type,
      loc_id: currentPlace.id,
    }),
    201,
  );
});

// What a warehouse can give right now, for the request form: GET /stock/availability?warehouse=<id>&ids=a,b,c
app.get('/availability', async (context) => {
  const query = context.req.query();
  const loc = await ledger.requireLocation(context.get('db'), 'warehouse', query.warehouse);
  const have = await tr.availability(
    context.get('db'),
    loc,
    String(query.ids || '')
      .split(',')
      .filter(Boolean)
      .slice(0, 200),
  );
  return context.json({ items: Object.fromEntries(have) });
});

app.get('/transfers', async (context) =>
  context.json(await tr.list(context.get('db'), actor(context), context.req.query())),
);
app.post('/transfers', async (context) =>
  context.json(await tr.create(context.get('db'), actor(context), await context.req.json()), 201),
);
app.get('/transfers/:id', async (context) =>
  context.json({
    transfer: await tr.get(context.get('db'), actor(context), context.req.param('id')),
  }),
);
app.post('/transfers/:id/approve', async (context) =>
  context.json(
    await tr.approve(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      await context.req.json().catch(() => ({})),
    ),
  ),
);
app.post('/transfers/:id/reject', async (context) =>
  context.json(
    await tr.reject(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      (await context.req.json().catch(() => ({}))).note,
    ),
  ),
);
app.post('/transfers/:id/dispatch', async (context) =>
  context.json(
    await tr.dispatch(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      await context.req.json().catch(() => ({})),
    ),
  ),
);
app.post('/transfers/:id/receive', async (context) =>
  context.json(
    await tr.receive(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      await context.req.json().catch(() => ({})),
    ),
  ),
);
app.post('/transfers/:id/cancel', async (context) =>
  context.json(await tr.cancel(context.get('db'), actor(context), context.req.param('id'))),
);

app.get('/adjustments', async (context) =>
  context.json(await ops.listAdjustments(context.get('db'), actor(context), context.req.query())),
);
app.post('/adjustments', async (context) => {
  const data = await context.req.json();
  const currentPlace = place(context, data);
  return context.json(
    await ops.writeOff(context.get('db'), actor(context), {
      ...data,
      loc_type: currentPlace.type,
      loc_id: currentPlace.id,
    }),
    201,
  );
});
app.post('/adjustments/:id/:action', async (context) => {
  const body = await context.req.json().catch(() => ({}));
  return context.json(
    await ops.decideAdjustment(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      context.req.param('action'),
      body.note,
    ),
  );
});
app.post('/counts', async (context) => {
  const data = await context.req.json();
  const currentPlace = place(context, data);
  return context.json(
    await ops.count(context.get('db'), actor(context), {
      ...data,
      loc_type: currentPlace.type,
      loc_id: currentPlace.id,
    }),
  );
});

app.get('/expiry', async (context) =>
  context.json(await ops.expiryReport(context.get('db'), actor(context), context.req.query())),
);
app.put('/batches/:id', async (context) =>
  context.json(
    await ops.updateBatch(
      context.get('db'),
      actor(context),
      context.req.param('id'),
      await context.req.json(),
    ),
  ),
);

app.get('/reports/:type', async (context) => {
  if (actor(context).role !== 'admin') throw forbidden('Only the owner can open stock reports.');
  return context.json(
    await rep.run(context.get('db'), context.req.param('type'), context.req.query()),
  );
});

app.route('/uploads', uploads);

app.get('/settings', async (context) =>
  context.json({ settings: await warehouses.getSettings(context.get('db')) }),
);
app.put('/settings', async (context) => {
  if (actor(context).role !== 'admin') throw forbidden('Only the owner can change these.');
  return context.json({
    settings: await warehouses.saveSettings(context.get('db'), await context.req.json()),
  });
});

export default app;
