// Marketing, admin side: ask for ads, see where each request is and what it brought.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as marketing from '../../shared/services/marketing/index.js';

const app = new Hono();
app.get('/', async (context) => context.json(await marketing.list(context.get('db'), context.env)));
app.get('/targets', async (context) => context.json(await marketing.targets(context.get('db'))));
app.post('/', async (context) =>
  context.json(
    await marketing.create(context.get('db'), context.env, await readJson(context)),
    201,
  ),
);
app.post('/:id/cancel', async (context) =>
  context.json(await marketing.cancel(context.get('db'), context.req.param('id'))),
);
export default app;
