// Owner: the weekly delivery/pickup time slots, and who is booked into each.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as slots from '../../shared/services/slots/index.js';

const app = new Hono();
const db = (item) => item.get('db');

app.get('/', async (context) => context.json({ config: await slots.getConfig(db(context)) }));
app.put('/', async (context) =>
  context.json({ config: await slots.saveConfig(db(context), await readJson(context)) }),
);
app.get('/schedule', async (context) =>
  context.json(
    await slots.schedule(
      db(context),
      Math.min(14, Math.max(1, Number(context.req.query('days')) || 7)),
    ),
  ),
);

export default app;
