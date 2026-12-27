// Admin: categories.
import { Hono } from 'hono';
import * as limits from '../services/store/limits.js';
import { conflict, notFound } from '../../shared/lib/http.js';
import { uniqueSlug } from '../../shared/lib/slug.js';
import * as categories from '../../shared/repos/categoryRepo.js';
import { localizeOne } from '../../shared/services/media/localize.js';
import { parseCategory } from '../services/products/input.js';

const app = new Hono();

// ?all=1 returns everything (pickers); otherwise one page at a time (infinite list).
app.get('/', async (context) => {
  const query = context.req.query();
  if (query.all) return context.json({ items: await categories.list(context.get('db')) });
  return context.json(
    await categories.listPage(context.get('db'), {
      q: query.q?.trim(),
      page: Math.max(1, Number(query.page) || 1),
      limit: Math.min(50, Number(query.limit) || 20),
    }),
  );
});

app.post('/', async (context) => {
  const db = context.get('db');
  await limits.assertRoom(db, 'categories');
  const { slugBase, ...data } = parseCategory(await context.req.json());
  data.slug = await uniqueSlug(db, 'categories', slugBase);
  const copied = await localizeOne(context.env, data.image_url);
  data.image_url = copied.link;
  const category = await categories.create(db, data);
  await limits.assertAfter(db, 'categories', () => categories.remove(db, category.id));
  return context.json({ category, imagesNotCopied: copied.failed }, 201);
});

app.put('/:id', async (context) => {
  const db = context.get('db');
  const id = context.req.param('id');
  if (!(await categories.findById(db, id))) throw notFound('Category not found');
  const { slugBase, ...data } = parseCategory(await context.req.json());
  data.slug = await uniqueSlug(db, 'categories', slugBase, id);
  const copied = await localizeOne(context.env, data.image_url);
  data.image_url = copied.link;
  return context.json({
    category: await categories.update(db, id, data),
    imagesNotCopied: copied.failed,
  });
});

app.delete('/:id', async (context) => {
  const db = context.get('db');
  const id = context.req.param('id');
  if ((await categories.countProducts(db, id)) > 0) {
    const kept = await db.first(
      'SELECT COUNT(*) AS n FROM products WHERE category_id = ? AND archived_at IS NOT NULL',
      [id],
    );
    throw conflict(
      Number(kept?.n) > 0
        ? 'This category still has products, some of them archived. Move them to another category first (Products → Archived for the archived ones).'
        : 'Move or delete the products in this category first',
    );
  }
  await categories.remove(db, id);
  return context.json({ ok: true });
});

export default app;
