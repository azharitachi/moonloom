// Shopper (branch stores only): which branches can serve this cart, with distance, pickup or delivery, and fee.
import { Hono } from 'hono';
import { badRequest } from '../../shared/lib/http.js';
import * as index from '../../shared/services/fulfilment/index.js';

const app = new Hono();

// Branch stores only. The checkout asks "which branches can serve this cart?" (distance, pickup, delivery, fee).
app.post('/options', async (context) => {
  const db = context.get('db');
  await index.requireEnabled(db);
  const body = await context.req.json();
  const lines = Array.isArray(body.items)
    ? body.items.slice(0, 50).map((item) => ({
        variantId: String(item.variantId || ''),
        qty: Math.max(1, Math.min(100, Number(item.qty) || 1)),
      }))
    : [];
  if (!lines.length) throw badRequest('Your cart is empty');
  const lat =
    body.lat === null || body.lat === undefined || body.lat === '' ? null : Number(body.lat);
  const lng =
    body.lng === null || body.lng === undefined || body.lng === '' ? null : Number(body.lng);
  return context.json(
    await index.options(db, lines, lat != null && lng != null ? { lat, lng } : null),
  );
});

export default app;
