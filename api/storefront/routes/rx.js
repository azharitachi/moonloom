// Prescriptions, shopper side: upload, saved ones, attach to an order, view your own file.
import { Hono } from 'hono';
import { appOnly } from '../../shared/middleware/appGuard.js';
import { requireAuth } from '../../shared/middleware/auth.js';
import { readJson } from '../../shared/lib/http.js';
import * as rx from '../../shared/services/rx/index.js';
import { priceLines } from '../../shared/services/orders/pricing.js';

const app = new Hono();

// Does this cart need a prescription? Used by the cart and checkout.
app.post('/check', async (context) => {
  const body = await readJson(context);
  const ids = (Array.isArray(body.items) ? body.items : [])
    .map((item) => item?.variantId)
    .filter((item) => typeof item === 'string')
    .slice(0, 100);
  if (!ids.length) return context.json({ required: false, products: [] });
  const { items } = await priceLines(
    context.get('db'),
    ids.map((variantId) => ({ variantId, qty: 1 })),
    { strict: false },
  );
  const flagged = await rx.flaggedProducts(
    context.get('db'),
    items.map((item) => item.product_id),
  );
  return context.json({ required: flagged.length > 0, products: flagged.map((item) => item.name) });
});

app.post('/uploads', appOnly('GUARD_ORDERS'), async (context) => {
  await rx.requireRx(context.get('db'));
  return context.json(
    await rx.createUpload(
      context.get('db'),
      context.env,
      context.get('user'),
      await context.req.formData(),
    ),
    201,
  );
});
app.get('/mine', requireAuth, async (context) => {
  await rx.requireRx(context.get('db'));
  return context.json(await rx.mine(context.get('db'), context.get('user')));
});
app.post('/orders/attach', appOnly('GUARD_ORDERS'), async (context) => {
  await rx.requireRx(context.get('db'));
  return context.json(
    await rx.attachToOrder(context.get('db'), context.get('user'), await readJson(context)),
  );
});
app.get('/file/:id', (context) =>
  rx.fileFor(
    context.get('db'),
    context.env,
    context.get('user'),
    context.req.param('id'),
    context.req.query('t'),
  ),
);

export default app;
