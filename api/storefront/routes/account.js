// Shopper: their account, addresses, preferences, loyalty and cancelling an order.
import { Hono } from 'hono';
import { requireAuth } from '../../shared/middleware/auth.js';
import { forbidden, notFound } from '../../shared/lib/http.js';
import { clientIp } from '../../shared/middleware/appGuard.js';
import * as track from '../../shared/services/orders/track.js';
import { saveReturnFile } from '../services/orders/returnFiles.js';
import * as account from '../../shared/repos/accountRepo.js';
import { queueEmail } from '../../shared/services/email/index.js';
import * as returns from '../../shared/services/orders/returns.js';
import * as service from '../services/accounts/index.js';
import * as loyalty from '../../shared/services/loyalty/index.js';
import { cardsByIds } from '../services/catalog/search.js';

const app = new Hono();

app.use('*', requireAuth);
// Signed in as someone else ("sign in as"): their own sign-in details stay theirs.
app.use('*', async (context, next) => {
  if (
    context.get('user').imp &&
    ['PUT', 'POST', 'DELETE'].includes(context.req.method) &&
    /^\/api\/account\/(password|profile)$/.test(context.req.path)
  )
    throw forbidden(
      "You are signed in as someone else, so you can't change this person's sign-in details.",
    );
  await next();
});
const uid = (item) => item.get('user').id;

app.get('/', async (context) =>
  context.json(await service.overview(context.get('db'), uid(context))),
);
app.get('/loyalty', async (context) =>
  context.json(await loyalty.accountView(context.get('db'), context.get('user'))),
);
app.put('/profile', async (context) =>
  context.json({
    user: await service.updateProfile(context.get('db'), uid(context), await context.req.json()),
  }),
);
app.put('/password', async (context) => {
  await service.changePassword(context.get('db'), uid(context), await context.req.json());
  return context.json({ ok: true });
});
app.put('/prefs', async (context) =>
  context.json({
    prefs: await service.updatePrefs(context.get('db'), uid(context), await context.req.json()),
  }),
);
app.post('/addresses', async (context) =>
  context.json(
    {
      address: await service.saveAddress(context.get('db'), uid(context), await context.req.json()),
    },
    201,
  ),
);
app.put('/addresses/:id', async (context) =>
  context.json({
    address: await service.saveAddress(
      context.get('db'),
      uid(context),
      await context.req.json(),
      context.req.param('id'),
    ),
  }),
);
app.delete('/addresses/:id', async (context) => {
  await service.removeAddress(context.get('db'), uid(context), context.req.param('id'));
  return context.json({ ok: true });
});
app.post('/orders/:id/cancel', async (context) =>
  context.json({
    order: await service.cancelOrder(context.get('db'), uid(context), context.req.param('id')),
  }),
);

app.post('/uploads', async (context) =>
  context.json(await saveReturnFile(context.env, (await context.req.formData()).get('file')), 201),
);

// Adds a guest order (found by order number + the phone used at checkout) to this account.
app.post('/orders/claim', async (context) => {
  const order = await track.claim(
    context.get('db'),
    uid(context),
    await context.req.json(),
    clientIp(context),
  );
  return context.json({ order: await track.publicOrder(context.get('db'), order) });
});

// Return request: items + reason. The seller approves or refuses it in Admin → Orders.
app.post('/orders/:id/return', async (context) => {
  const requestReturn = await returns.requestReturn(
    context.get('db'),
    uid(context),
    context.req.param('id'),
    await context.req.json(),
  );
  const ret = requestReturn.order.returns.find(
    (currentReturn) => currentReturn.id === requestReturn.returnId,
  );
  queueEmail(context, 'return_requested', { order: requestReturn.order, ret });
  return context.json({ order: requestReturn.order }, 201);
});

// Saved items (heart button). The ids list is small and lets every card show its heart state.
app.get('/wishlist', async (context) => {
  const ids = await account.wishlistIds(context.get('db'), uid(context));
  return context.json({ ids, items: await cardsByIds(context.get('db'), ids) });
});
app.put('/wishlist/:productId', async (context) => {
  const db = context.get('db');
  const id = context.req.param('productId');
  if (!(await db.first('SELECT id FROM products WHERE id = ?', [id])))
    throw notFound('Product not found');
  await account.addWish(db, uid(context), id);
  return context.json({ ok: true });
});
app.delete('/wishlist/:productId', async (context) => {
  await account.removeWish(context.get('db'), uid(context), context.req.param('productId'));
  return context.json({ ok: true });
});

export default app;
