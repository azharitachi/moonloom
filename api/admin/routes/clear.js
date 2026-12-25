// Admin: see what clearing the store would remove, then clear it (the confirm word is checked on the server).
import { Hono } from 'hono';
import * as clear from '../services/store/clearData.js';

const app = new Hono();
// What a clear would remove (counts), so the admin sees the size of it before confirming.
app.get('/', async (context) =>
  context.json({ would_delete: await clear.preview(context.get('db')) }),
);
// Body: { confirm: "delete" }. The server checks the word too, not just the app.
app.post('/', async (context) => {
  const body = await context.req.json().catch(() => ({}));
  return context.json(await clear.clearAll(context.get('db'), body));
});
export default app;
