// Messages, shopper side: the shopper's own conversations with the store. Logged-in shoppers only.
import { Hono } from 'hono';
import { appOnly } from '../../shared/middleware/appGuard.js';
import { requireAuth } from '../../shared/middleware/auth.js';
import { readJson } from '../../shared/lib/http.js';
import * as inbox from '../../shared/services/inbox/index.js';

const app = new Hono();
app.use('*', requireAuth);
app.use('*', async (context, next) => {
  await inbox.requireInbox(context.get('db'));
  await next();
});

app.get('/', async (context) =>
  context.json({ items: await inbox.listMine(context.get('db'), context.get('user')) }),
);
app.get('/unread', async (context) =>
  context.json({ unread: await inbox.unreadMine(context.get('db'), context.get('user')) }),
);
app.get('/:id', async (context) =>
  context.json({
    thread: await inbox.getMine(context.get('db'), context.get('user'), context.req.param('id')),
  }),
);
app.post('/', appOnly('GUARD_ORDERS'), async (context) =>
  context.json(
    {
      thread: await inbox.createMine(
        context.get('db'),
        context.get('user'),
        await readJson(context),
      ),
    },
    201,
  ),
);
app.post('/:id/reply', appOnly('GUARD_ORDERS'), async (context) =>
  context.json({
    thread: await inbox.replyMine(
      context.get('db'),
      context.get('user'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);

export default app;
