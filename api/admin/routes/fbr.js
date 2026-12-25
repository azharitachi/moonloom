// Owner: the business behind the till (NTN), outlets, product tax details, the invoices sent to FBR, and the sandbox tests.
import { Hono } from 'hono';
import { notFound, readJson } from '../../shared/lib/http.js';
import * as fbr from '../services/fbr/index.js';

const app = new Hono();
const db = (item) => item.get('db');

app.get('/', async (context) => {
  const store = await fbr.getStore(db(context));
  if (!store.enabled) return context.json({ enabled: false });
  await fbr.flushDue(db(context), context.env, 3); // a waiting invoice does not need anyone to remember it
  return context.json(await fbr.overview(db(context), context.env));
});

app.use('*', async (item, next) => {
  await fbr.requireFbr(db(item));
  await next();
});

// the store's own business, and the defaults for products with no tax details of their own
app.put('/business', async (context) => {
  await fbr.config.saveDefaultBusiness(db(context), await readJson(context));
  return context.json(await fbr.overview(db(context), context.env));
});
app.put('/settings', async (context) => {
  await fbr.config.saveSettings(db(context), await readJson(context));
  return context.json(await fbr.overview(db(context), context.env));
});
app.post('/businesses', async (context) =>
  context.json(await fbr.config.addBusiness(db(context), await readJson(context)), 201),
);
app.put('/businesses/:id', async (context) => {
  await fbr.config.updateBusiness(db(context), context.req.param('id'), await readJson(context));
  return context.json({ ok: true });
});
app.delete('/businesses/:id', async (context) => {
  await fbr.config.removeBusiness(db(context), context.req.param('id'));
  return context.json({ ok: true });
});
app.put('/branches/:id', async (context) => {
  await fbr.config.saveBranch(db(context), context.req.param('id'), await readJson(context));
  return context.json({ ok: true });
});

app.get('/reference/:name', async (context) =>
  context.json(
    await fbr.reference(db(context), context.env, context.req.param('name'), {
      q: context.req.query('q'),
      saleType: context.req.query('sale_type'),
    }),
  ),
);

app.get('/products/:id', async (context) => {
  const [own, eff] = await Promise.all([
    fbr.config.productTax(db(context), context.req.param('id')),
    fbr.config.effectiveTax(db(context), [context.req.param('id')]),
  ]);
  return context.json({ own, effective: eff.get(context.req.param('id')) });
});
app.put('/products/:id', async (context) => {
  await fbr.config.saveProductTax(db(context), context.req.param('id'), await readJson(context));
  const eff = await fbr.config.effectiveTax(db(context), [context.req.param('id')]);
  return context.json({
    own: await fbr.config.productTax(db(context), context.req.param('id')),
    effective: eff.get(context.req.param('id')),
  });
});
// products that would be rejected: missing HS code, unit, sale type or rate (own or default)
app.get('/missing', async (context) => {
  const rows = await db(context).all(
    'SELECT id, name FROM products WHERE is_active = 1 ORDER BY name LIMIT 500',
  );
  const eff = await fbr.config.effectiveTax(
    db(context),
    rows.map((row) => row.id),
  );
  const items = rows.filter((row) => {
    const text = eff.get(row.id);
    return !(text.hs_code && text.uom && text.sale_type && text.rate);
  });
  return context.json({ items: items.slice(0, 100), total: items.length, checked: rows.length });
});

// every active product with the tax details it will be sent with: its own, or the store defaults
app.get('/products', async (context) => {
  const { q: query = '', filter = 'all', page = '1' } = context.req.query();
  const rows = await db(context).all(
    'SELECT id, name FROM products WHERE is_active = 1 AND name LIKE ? ORDER BY name LIMIT 1000',
    [`%${query.trim()}%`],
  );
  const eff = await fbr.config.effectiveTax(
    db(context),
    rows.map((row) => row.id),
  );
  const all = rows.map((row) => {
    const text = eff.get(row.id);
    return {
      id: row.id,
      name: row.name,
      own: text.own,
      complete: !!(text.hs_code && text.uom && text.sale_type && text.rate),
      hs_code: text.hs_code,
      uom: text.uom,
      sale_type: text.sale_type,
      rate: text.rate,
    };
  });
  const items = all.filter((item) =>
    filter === 'custom' ? item.own : filter === 'missing' ? !item.complete : true,
  );
  const per = 25;
  const max = Math.max(1, Number(page) || 1);
  return context.json({
    items: items.slice((max - 1) * per, max * per),
    total: items.length,
    counts: {
      all: all.length,
      custom: all.filter((item) => item.own).length,
      missing: all.filter((item) => !item.complete).length,
    },
  });
});

app.get('/invoices', async (context) => {
  const query = context.req.query();
  return context.json(
    await fbr.queue.list(db(context), {
      status: query.status,
      q: query.q,
      page: query.page,
      limit: query.limit,
    }),
  );
});
app.get('/invoices/:id', async (context) => {
  const detail = await fbr.queue.detail(db(context), context.req.param('id'));
  if (!detail) throw notFound('Invoice not found');
  return context.json({ invoice: detail });
});
app.post('/invoices/:id/retry', async (context) => {
  const retryOne = await fbr.queue.retryOne(db(context), context.env, context.req.param('id'));
  if (!retryOne) throw notFound('Invoice not found');
  return context.json({
    invoice: {
      id: retryOne.id,
      status: retryOne.status,
      invoice_number: retryOne.invoice_number,
      error: retryOne.error,
    },
  });
});
app.post('/retry-all', async (context) =>
  context.json(await fbr.queue.retryAll(db(context), context.env)),
);

app.get('/scenarios', async (context) =>
  context.json(await fbr.scenarios.list(db(context), context.req.query('profile'))),
);
app.put('/scenarios/:id', async (context) => {
  await fbr.scenarios.save(
    db(context),
    context.req.query('profile'),
    context.req.param('id'),
    await readJson(context),
  );
  return context.json(await fbr.scenarios.list(db(context), context.req.query('profile')));
});
app.post('/scenarios/run', async (context) => {
  const json = await readJson(context);
  const result = await fbr.scenarios.run(db(context), context.env, {
    profileId: json.profile_id,
    ids: json.ids,
    all: !!json.all,
    buyerNtn: String(json.buyer_ntn || ''),
  });
  return context.json({ ...result, ...(await fbr.scenarios.list(db(context), json.profile_id)) });
});

export default app;
