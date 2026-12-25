// The till: what a cashier can do at their own branch. Nothing else is reachable with a cashier login.
import { Hono } from 'hono';
import { appOnly } from '../../../shared/middleware/appGuard.js';
import { requireAuth } from '../../../shared/middleware/auth.js';
import { readJson } from '../../../shared/lib/http.js';
import * as pos from '../../../shared/services/pos/index.js';
import * as rx from '../../../shared/services/rx/index.js';
import * as reporting from '../../../shared/services/taxReporting/index.js';
import * as loyalty from '../../../shared/services/loyalty/index.js';

const app = new Hono();
app.use('*', requireAuth);
app.use('*', appOnly('GUARD_ADMIN_WRITES'));
app.use('*', async (count, next) => {
  count.set('cashier', await pos.cashierOf(count.get('db'), count.get('user')));
  await next();
});

const me = (item) => item.get('cashier');
const db = (item) => item.get('db');

app.get('/me', async (context) => {
  const settings = await pos.getSettings(db(context));
  const shift = await pos.openShiftOf(db(context), me(context).id);
  return context.json({
    cashier: {
      id: me(context).id,
      name: me(context).name,
      maxDiscountPct: me(context).maxDiscountPct,
      canRefund: me(context).canRefund,
    },
    branch: me(context).branch,
    settings: {
      paper: settings.paper,
      receipt_header: settings.receipt_header,
      receipt_footer: settings.receipt_footer,
      manager_pin_set: settings.has_pin,
      max_discount_pct: settings.max_discount_pct,
    },
    shift: shift ? await pos.shiftSummary(db(context), shift) : null,
  });
});

// Find a customer's points by phone number before the sale. Nothing is created until the sale is paid.
app.get('/loyalty', async (context) =>
  context.json(await loyalty.tillLookup(db(context), context.req.query('phone') || '')),
);

app.post('/shift/open', async (context) =>
  context.json(
    { shift: await pos.openShift(db(context), me(context), await readJson(context)) },
    201,
  ),
);
app.get('/shift', async (context) => {
  const openShift = await pos.openShiftOf(db(context), me(context).id);
  return context.json({ shift: openShift ? await pos.shiftSummary(db(context), openShift) : null });
});
app.post('/shift/close', async (context) =>
  context.json({ shift: await pos.closeShift(db(context), me(context), await readJson(context)) }),
);

app.get('/items', async (context) =>
  context.json(
    await pos.searchItems(db(context), me(context).branch.id, {
      q: context.req.query('q') || '',
      category: context.req.query('category') || '',
      page: context.req.query('page'),
      limit: context.req.query('limit'),
    }),
  ),
);
app.get('/barcode/:code', async (context) =>
  context.json({
    item: await pos.itemByBarcode(db(context), me(context).branch.id, context.req.param('code')),
  }),
);

app.post('/quote', async (context) => {
  await pos.requireShift(db(context), me(context));
  return context.json(await pos.quote(db(context), me(context), await readJson(context)));
});
app.post('/sales', async (context) => {
  const sale = await pos.createSale(db(context), me(context), await readJson(context));
  // report it (FBR, the provincial authority ...); a sale sent twice by the till (duplicate) is picked up again here if the first try never got through
  await reporting.afterSale(db(context), context.env, sale.receipt.id, me(context).branch.id);
  context.executionCtx?.waitUntil?.(reporting.flushDue(db(context), context.env, 3));
  return context.json(
    { ...sale, receipt: await pos.receipt(db(context), sale.receipt.id) },
    sale.duplicate ? 200 : 201,
  );
});
app.get('/sales', async (context) => {
  const query = context.req.query();
  return context.json(
    await pos.listSales(db(context), me(context), {
      scope: query.scope,
      q: query.q,
      page: query.page,
      limit: query.limit,
    }),
  );
});
app.get('/sales/:id', async (context) =>
  context.json({ receipt: await pos.saleOf(db(context), me(context), context.req.param('id')) }),
);
app.post('/sales/:id/refund', async (context) => {
  const refundSale = await pos.refundSale(
    db(context),
    me(context),
    context.req.param('id'),
    await readJson(context),
  );
  await reporting.afterRefund(
    db(context),
    context.env,
    refundSale.refund.id,
    context.req.param('id'),
    me(context).branch.id,
  );
  return context.json(
    { ...refundSale, receipt: await pos.receipt(db(context), context.req.param('id')) },
    201,
  );
});

// Pharmacy: a photo of the prescription taken at the counter, and saved prescriptions to reuse.
app.post('/rx/upload', async (context) => {
  await rx.requireRx(db(context));
  return context.json(
    await rx.createUpload(db(context), context.env, null, await context.req.formData(), {
      source: 'pos',
      branchId: me(context).branch.id,
    }),
    201,
  );
});
app.get('/rx', async (context) => {
  await rx.requireRx(db(context));
  return context.json(await rx.searchSaved(db(context), context.req.query('q')));
});

app.get('/holds', async (context) => context.json(await pos.listHolds(db(context), me(context))));
app.post('/holds', async (context) =>
  context.json(await pos.holdCart(db(context), me(context), await readJson(context)), 201),
);
app.post('/holds/:id/resume', async (context) =>
  context.json(await pos.resumeHold(db(context), me(context), context.req.param('id'))),
);
app.delete('/holds/:id', async (context) => {
  await pos.dropHold(db(context), me(context), context.req.param('id'));
  return context.json({ ok: true });
});

export default app;
