// Owner: the provincial tax authority the till reports to (PRA, SRB or KPRA): the credentials it issued, and the invoices sent.
import { Hono } from 'hono';
import { badRequest, notFound, readJson } from '../../shared/lib/http.js';
import * as authority from '../services/authority/index.js';

const app = new Hono();
const db = (item) => item.get('db');

app.get('/', async (context) => {
  const store = await authority.getStore(db(context));
  if (store.enabled) await authority.flushDue(db(context), context.env, 3); // a waiting invoice does not need anyone to remember it
  return context.json(await authority.overview(db(context), context.env));
});

app.use('*', async (item, next) => {
  await authority.requireAuthority(db(item));
  await next();
});

app.put('/settings', async (context) => {
  await authority.config.saveSettings(db(context), context.env, await readJson(context));
  return context.json(await authority.overview(db(context), context.env));
});
app.put('/outlets/:id', async (context) => {
  await authority.config.saveOutlet(
    db(context),
    context.env,
    context.req.param('id'),
    await readJson(context),
  );
  return context.json(await authority.overview(db(context), context.env));
});

app.get('/invoices', async (context) => {
  const query = context.req.query();
  return context.json(
    await authority.queue.list(db(context), {
      status: query.status,
      q: query.q,
      page: query.page,
      limit: query.limit,
    }),
  );
});
app.get('/invoices/:id', async (context) => {
  const detail = await authority.queue.detail(db(context), context.req.param('id'));
  if (!detail) throw notFound('Invoice not found');
  return context.json(detail);
});
app.post('/invoices/:id/retry', async (context) => {
  const retryOne = await authority.queue.retryOne(
    db(context),
    context.env,
    context.req.param('id'),
  );
  if (!retryOne) throw notFound('Invoice not found');
  return context.json({
    status: retryOne.status,
    error: retryOne.error,
    invoice_number: retryOne.invoice_number,
  });
});
app.post('/invoices/:id/dismiss', async (context) => {
  if (!(await authority.queue.dismiss(db(context), context.req.param('id'))))
    throw badRequest('Only an invoice the authority did not accept can be dismissed');
  return context.json({ ok: true });
});
app.post('/retry-all', async (context) =>
  context.json(await authority.queue.retryAll(db(context), context.env)),
);

export default app;
