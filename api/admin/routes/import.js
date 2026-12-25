// Admin: import products from an Excel file.
import { Hono } from 'hono';
import { runImport } from '../services/importer/index.js';
import * as notify from '../../shared/services/products/notify.js';

const app = new Hono();

// POST /api/admin/import?dry=1  -> validate only.  Without dry -> apply.
app.post('/', async (context) => {
  const db = context.get('db');
  const dry = context.req.query('dry') === '1';
  const before = dry ? null : await notify.states(db);
  const result = await runImport(db, await context.req.json(), { dry, env: context.env });
  // an import can make products available too: tell the people waiting, same as saving a product
  if (result.applied)
    result.notices = await notify.announce(context, before, await notify.states(db));
  return context.json(result);
});

export default app;
