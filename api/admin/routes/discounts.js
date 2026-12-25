// Admin: promotions and discount codes.
import { Hono } from 'hono';
import * as limits from '../services/store/limits.js';
import { conflict, notFound } from '../../shared/lib/http.js';
import * as repo from '../../shared/repos/discountRepo.js';
import { isLive } from '../../shared/services/discounts/engine.js';
import { parseDiscount } from '../services/discounts/input.js';
import { nowIso } from '../../shared/lib/ids.js';
import { optionText } from '../../shared/lib/options.js';

const app = new Hono();

// live | scheduled | ended | off | used_up  (what the admin sees as the status pill)
const statusOf = (data, now) => {
  if (!data.is_active) return 'off';
  if (data.starts_at && data.starts_at > now) return 'scheduled';
  if (data.ends_at && data.ends_at <= now) return 'ended';
  if (data.usage_limit != null && data.used_count >= data.usage_limit) return 'used_up';
  return isLive(data, now) ? 'live' : 'off';
};

async function names(db, items) {
  const ids = [...new Set(items.map((item) => item.product_id))];
  if (!ids.length) return new Map();
  const rows = await db.all(
    `SELECT id, name, images FROM products WHERE id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return new Map(rows.map((row) => [row.id, row]));
}

app.get('/', async (context) => {
  const db = context.get('db');
  const now = nowIso();
  const all = await repo.listAll(db);
  return context.json({
    items: all.map((item) => ({
      ...item,
      status: statusOf(item, now),
      item_count: item.items.length,
    })),
  });
});

app.get('/:id', async (context) => {
  const db = context.get('db');
  const byId = await repo.findById(db, context.req.param('id'));
  if (!byId) throw notFound('Promotion not found');
  const info = await names(db, byId.items);
  const variants = byId.items.some((item) => item.variant_id)
    ? await db.all(
        `SELECT id, size, color, extra FROM product_variants WHERE id IN (${byId.items
          .filter((item) => item.variant_id)
          .map(() => '?')
          .join(',')})`,
        byId.items.filter((item) => item.variant_id).map((item) => item.variant_id),
      )
    : [];
  const vmap = new Map(variants.map((variant) => [variant.id, variant]));
  return context.json({
    discount: {
      ...byId,
      status: statusOf(byId, nowIso()),
      items: byId.items.map((item) => {
        const product = info.get(item.product_id);
        let image = '';
        try {
          image = JSON.parse(product?.images || '[]')[0] || '';
        } catch {
          /* ignore */
        }
        return {
          ...item,
          product_name: product?.name || '(deleted product)',
          image,
          variant_label: item.variant_id
            ? optionText(vmap.get(item.variant_id) || {}, null, { glue: ' · ' })
            : '',
        };
      }),
    },
  });
});

async function save(context, id) {
  const db = context.get('db');
  if (!id) await limits.assertRoom(db, 'promotions');
  const data = parseDiscount(await context.req.json());
  if (data.code && (await repo.codeTaken(db, data.code, id)))
    throw conflict('Another promotion already uses this code');
  if (id) return repo.update(db, id, data);
  const created = await repo.create(db, data);
  await limits.assertAfter(db, 'promotions', () => repo.remove(db, created.id));
  return created;
}

app.post('/', async (context) => context.json({ discount: await save(context, null) }, 201));
app.put('/:id', async (context) => {
  if (!(await repo.findById(context.get('db'), context.req.param('id'))))
    throw notFound('Promotion not found');
  return context.json({ discount: await save(context, context.req.param('id')) });
});
app.delete('/:id', async (context) => {
  await repo.remove(context.get('db'), context.req.param('id'));
  return context.json({ ok: true });
});

export default app;
