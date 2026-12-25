// The pharmacist's desk: review prescriptions and print the register. The owner can do the same.
import { Hono } from 'hono';
import { appOnly } from '../../../shared/middleware/appGuard.js';
import { requireAuth } from '../../../shared/middleware/auth.js';
import { forbidden, readJson } from '../../../shared/lib/http.js';
import * as rx from '../../../shared/services/rx/index.js';

const app = new Hono();
app.use('*', requireAuth);
app.use('*', appOnly('GUARD_ADMIN_WRITES'));
app.use('*', async (item, next) => {
  const who = item.get('user');
  rx.requireReviewer(who);
  await rx.requireRx(item.get('db'));
  if (
    who.role === 'pharmacist' &&
    !(await item.get('db').first('SELECT user_id FROM rx_staff WHERE user_id = ?', [who.id]))
  )
    throw forbidden('This login is no longer active');
  await next();
});
app.get('/me', async (context) =>
  context.json({
    user: context.get('user'),
    valid_days: rx.VALID_DAYS,
    default_days: rx.DEFAULT_VALID_DAYS,
  }),
);
app.get('/queue', async (context) => {
  const query = context.req.query();
  return context.json(
    await rx.queue(context.get('db'), {
      status: query.status || 'pending',
      q: query.q,
      page: query.page,
      limit: query.limit,
    }),
  );
});
app.get('/register', async (context) => {
  const query = context.req.query();
  return context.json(
    await rx.register(context.get('db'), {
      from: query.from,
      to: query.to,
      tz: query.tz === undefined ? 300 : Number(query.tz),
    }),
  );
});
app.get('/prescriptions/:id', async (context) =>
  context.json({ prescription: await rx.detail(context.get('db'), context.req.param('id')) }),
);
app.post('/prescriptions/:id/review', async (context) =>
  context.json({
    prescription: await rx.review(
      context.get('db'),
      context.get('user'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);

export default app;
