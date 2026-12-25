// Owner: connect the store's JazzCash account (only for stores where the service owner switched online payments on).
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as jazzcash from '../../shared/services/jazzcash/index.js';

const app = new Hono();
const origin = (context) => new URL(context.req.url).origin;
app.get('/', async (context) =>
  context.json({ gateway: await jazzcash.config(context.get('db'), origin(context)) }),
);
app.put('/', async (context) =>
  context.json({
    gateway: await jazzcash.save(context.get('db'), await readJson(context), origin(context)),
  }),
);
export default app;
