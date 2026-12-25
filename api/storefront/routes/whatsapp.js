// WhatsApp calls this address: once to check it, then with delivery reports (sent, delivered, read, failed).
import { Hono } from 'hono';
import * as whatsapp from '../../shared/services/whatsapp/index.js';

const app = new Hono();

app.get('/webhook', (context) => {
  const token = context.env.WHATSAPP_VERIFY_TOKEN;
  const given = context.req.query('hub.verify_token');
  if (token && given === token && context.req.query('hub.mode') === 'subscribe')
    return context.text(context.req.query('hub.challenge') || '');
  return context.text('Not allowed', 403);
});
app.post('/webhook', async (context) => {
  const raw = await context.req.text();
  if (
    !(await whatsapp.validSignature(
      context.env.WHATSAPP_APP_SECRET,
      raw,
      context.req.header('x-hub-signature-256'),
    ))
  )
    return context.text('Not allowed', 401);
  let payload = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    return context.text('Bad request', 400);
  }
  await whatsapp.applyReports(context.get('db'), payload);
  await whatsapp.applyReplies(context.get('db'), payload); // a shopper tapped "Confirm order"
  return context.text('ok'); // WhatsApp only needs a quick 200
});

export default app;
