// Reviews, admin side: read them, hide one that should not be shown (it also stops counting), or delete it.
import { Hono } from 'hono';
import * as reviews from '../../shared/services/reviews/index.js';

const app = new Hono();
app.get('/', async (context) =>
  context.json(await reviews.listAdmin(context.get('db'), context.req.query())),
);
app.post('/:id/hide', async (context) =>
  context.json(await reviews.setHidden(context.get('db'), context.req.param('id'), true)),
);
app.post('/:id/show', async (context) =>
  context.json(await reviews.setHidden(context.get('db'), context.req.param('id'), false)),
);
app.delete('/:id', async (context) =>
  context.json(await reviews.remove(context.get('db'), context.req.param('id'))),
);
export default app;
