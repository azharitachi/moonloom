// Owner: move a shop here from another platform (Shopify first). The access token is used for the request and never saved.
import { Hono } from 'hono';
import { badRequest, readJson } from '../../shared/lib/http.js';
import * as migrate from '../services/migrate/index.js';
import * as images from '../services/migrate/images.js';
import { SourceError } from '../services/migrate/sources/shopify.js';
import * as notify from '../../shared/services/products/notify.js';

const app = new Hono();
// a message from the other platform (wrong token, store not found...) is the owner's to read, not a server fault
const friendly = async (fn) => {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof SourceError) throw badRequest(error.message);
    throw error;
  }
};

app.get('/sources', (context) => context.json({ sources: migrate.list() }));
app.post('/images', async (context) => {
  const value = await context.req.json().catch(() => ({}));
  return context.json(
    await images.mirror(context.get('db'), context.env, {
      skip: value.skip || {},
      all: !!value.all, // true: copy pictures from any public https address, not only the old shop's
    }),
  );
});
app.get('/images', async (context) =>
  context.json({
    remaining: await images.pending(
      context.get('db'),
      context.env,
      context.req.query('all') === '1',
    ),
  }),
);

app.post('/:source/test', async (context) =>
  context.json(
    await friendly(async () =>
      migrate.test(context.req.param('source'), (await readJson(context)).creds, context.env),
    ),
  ),
);
app.post('/:source/page', async (context) => {
  const db = context.get('db');
  const json = await readJson(context);
  const before = json.dry ? null : await notify.states(db);
  const out = await friendly(() =>
    migrate.runPage(db, context.env, context.req.param('source'), { ...json, dry: !!json.dry }),
  );
  if (before && out.entity === 'products')
    out.notices = await notify.announce(context, before, await notify.states(db));
  return context.json(out);
});

export default app;
