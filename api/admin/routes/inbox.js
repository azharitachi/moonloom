// Messages, admin side: every shopper conversation, reply, close and reopen.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as inbox from '../../shared/services/inbox/index.js';

const app = new Hono();
// when the module is off, the page still asks whether it is on (and shows how to get it)
app.get('/', async (context) => {
  const db = context.get('db');
  const mode = await inbox.getInboxMode(db);
  if (!mode.enabled) return context.json({ enabled: false, items: [], total: 0 });
  return context.json({
    enabled: true,
    retentionDays: mode.retentionDays,
    ...(await inbox.listStaff(db, {
      status: context.req.query('status') || 'open',
      search: context.req.query('q') || '',
      page: context.req.query('page'),
    })),
  });
});
app.use('*', async (context, next) => {
  await inbox.requireInbox(context.get('db'));
  await next();
});
app.get('/unread', async (context) =>
  context.json({ unread: await inbox.unreadStaff(context.get('db')) }),
);
app.get('/:id', async (context) =>
  context.json({ thread: await inbox.getStaff(context.get('db'), context.req.param('id')) }),
);
app.post('/:id/reply', async (context) =>
  context.json({
    thread: await inbox.replyStaff(
      context.get('db'),
      context.get('user'),
      context.req.param('id'),
      await readJson(context),
    ),
  }),
);
app.post('/:id/close', async (context) =>
  context.json({ thread: await inbox.setClosed(context.get('db'), context.req.param('id'), true) }),
);
app.post('/:id/reopen', async (context) =>
  context.json({
    thread: await inbox.setClosed(context.get('db'), context.req.param('id'), false),
  }),
);

export default app;
