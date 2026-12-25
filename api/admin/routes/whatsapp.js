// Owner: WhatsApp order messages. Switched on by the service provider (Console); here the store sees its credits and chooses what to send.
import { Hono } from 'hono';
import { badRequest, readJson } from '../../shared/lib/http.js';
import * as whatsapp from '../../shared/services/whatsapp/index.js';

const app = new Hono();

app.get('/', async (context) => context.json(await whatsapp.overview(context)));
app.put('/', async (context) => {
  await whatsapp.saveEvents(context.get('db'), await readJson(context));
  return context.json(await whatsapp.overview(context));
});
app.post('/test', async (context) => {
  const body = await readJson(context);
  if (!String(body.phone || '').trim())
    throw badRequest('Type the WhatsApp number to send the test to');
  const result = await whatsapp.sendTest(context, body.phone);
  return context.json({ result, ...(await whatsapp.overview(context)) });
});

export default app;
