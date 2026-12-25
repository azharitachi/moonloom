// Owner: set up PostEx, TCS and Leopards, see every parcel, follow the ones coming back, and the cash couriers owe the shop.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import { queueEmail } from '../../shared/services/email/index.js';
import { getIntegrations } from '../../shared/services/store/integrations.js';
import * as courier from '../services/courier/index.js';

const app = new Hono();
const db = (item) => item.get('db');
const notifier = (item) => (order) => queueEmail(item, 'order_status', { order });

app.get('/', async (context) => {
  await courier.sync(db(context), { max: 5, notify: notifier(context) }).catch(() => {}); // news about a few moving parcels, without waiting for a button
  const inte = await getIntegrations(db(context));
  if (!inte.couriers) return context.json({ enabled: false, accounts: [], counts: {} }); // manual store: no courier module
  const [accounts, counts] = await Promise.all([
    courier.accounts(db(context)),
    courier.counts(db(context)),
  ]);
  return context.json({ enabled: true, accounts, counts });
});
app.get('/available', async (context) =>
  context.json({ couriers: await courier.available(db(context)) }),
);

app.get('/shipments', async (context) => {
  const query = context.req.query();
  return context.json(
    await courier.list(db(context), {
      view: query.view || 'all',
      courier: query.courier || '',
      q: (query.q || '').trim().slice(0, 60),
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(50, Number(query.limit) || 20),
    }),
  );
});
app.post('/sync', async (context) =>
  context.json(
    await courier.sync(db(context), { max: 40, force: true, notify: notifier(context) }),
  ),
);
app.get('/cod', async (context) => context.json(await courier.codCash(db(context))));
app.post('/cod/settle', async (context) =>
  context.json(await courier.settle(db(context), (await readJson(context)).ids)),
);

app.post('/shipments/:id/cancel', async (context) =>
  context.json(await courier.cancelShipment(db(context), context.req.param('id'))),
);
app.post('/shipments/:id/advance', async (context) =>
  context.json(
    await courier.advance(db(context), context.req.param('id'), (await readJson(context)).status, {
      notify: notifier(context),
    }),
  ),
);
app.post('/shipments/:id/receive-return', async (context) =>
  context.json(
    await courier.receiveReturn(db(context), context.req.param('id'), {
      notify: notifier(context),
    }),
  ),
);

app.put('/:id', async (context) =>
  context.json({
    accounts: await courier.saveAccount(
      db(context),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.post('/:id/test', async (context) =>
  context.json(await courier.testConnection(db(context), context.req.param('id'))),
);
app.get('/:id/cities', async (context) =>
  context.json({ cities: await courier.cities(db(context), context.req.param('id')) }),
);

export default app;
