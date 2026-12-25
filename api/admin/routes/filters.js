// Admin: filters and their values.
import { Hono } from 'hono';
import { badRequest, notFound } from '../../shared/lib/http.js';
import * as filters from '../../shared/repos/filterRepo.js';
import { MAX_FILTERS } from '../../shared/repos/filterRepo.js';
import { parseFilter } from '../services/products/filterInput.js';

const app = new Hono();

app.get('/', async (context) =>
  context.json({ items: await filters.listAll(context.get('db')), max: MAX_FILTERS }),
);

app.post('/', async (context) => {
  const db = context.get('db');
  if ((await filters.count(db)) >= MAX_FILTERS)
    throw badRequest(`You can have at most ${MAX_FILTERS} filters. Delete or reuse one first.`);
  const data = parseFilter(await context.req.json(), 'custom');
  return context.json({ filter: await filters.create(db, data) }, 201);
});

// Body: { ids: [filterId, ...] } in the new display order. Registered before /:id.
app.put('/order', async (context) => {
  const { ids } = await context.req.json();
  if (!Array.isArray(ids) || !ids.length) throw badRequest('ids required');
  await filters.reorder(context.get('db'), ids);
  return context.json({ items: await filters.listAll(context.get('db')) });
});

app.put('/:id', async (context) => {
  const db = context.get('db');
  const existing = await filters.findById(db, context.req.param('id'));
  if (!existing) throw notFound('Filter not found');
  const data = parseFilter(await context.req.json(), existing.type);
  if (existing.type === 'option') data.label = existing.label; // named under Appearance → Product options
  return context.json({ filter: await filters.update(db, existing, data) });
});

app.delete('/:id', async (context) => {
  const db = context.get('db');
  const existing = await filters.findById(db, context.req.param('id'));
  if (!existing) throw notFound('Filter not found');
  if (existing.type === 'option')
    throw badRequest(
      'This filter belongs to a product option. Remove the option under Appearance → Product options.',
    );
  if (existing.type !== 'custom')
    throw badRequest('Built-in filters can be hidden but not deleted');
  await filters.remove(db, existing.id);
  return context.json({ ok: true });
});

export default app;
