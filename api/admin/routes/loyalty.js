// Owner: the rules for loyalty points, the people who hold points, and manual corrections.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as loyalty from '../../shared/services/loyalty/index.js';

const app = new Hono();
const db = (item) => item.get('db');

app.get('/', async (context) => context.json({ config: await loyalty.getConfig(db(context)) }));
app.put('/', async (context) =>
  context.json({ config: await loyalty.saveConfig(db(context), await readJson(context)) }),
);
app.get('/members', async (context) => {
  const query = context.req.query();
  return context.json(
    await loyalty.listMembers(db(context), {
      q: query.q || '',
      page: Math.max(1, Number(query.page) || 1),
      limit: 25,
    }),
  );
});
app.get('/members/:id', async (context) =>
  context.json(await loyalty.memberDetail(db(context), context.req.param('id'))),
);
app.post('/members/:id/adjust', async (context) => {
  const json = await readJson(context);
  return context.json(
    await loyalty.adjust(
      db(context),
      context.req.param('id'),
      json.points,
      json.note,
      context.get('user')?.email || 'Admin',
    ),
  );
});

export default app;
