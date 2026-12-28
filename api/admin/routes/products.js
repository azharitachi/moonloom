// Admin: products, bulk price changes and "notify me" lists.
import { Hono } from 'hono';
import { notFound } from '../../shared/lib/http.js';
import { productChanges } from '../../shared/lib/permissions.js';
import { assertCan } from '../../shared/middleware/teamAccess.js';
import { uniqueSlug } from '../../shared/lib/slug.js';
import * as filters from '../../shared/repos/filterRepo.js';
import * as products from '../../shared/repos/productRepo.js';
import { localizeList } from '../../shared/services/media/localize.js';
import { parseProduct } from '../services/products/input.js';
import * as limits from '../services/store/limits.js';
import * as notify from '../../shared/services/products/notify.js';
import { variantCap } from '../services/store/limits.js';
import { getConfig } from '../../shared/services/siteConfig/index.js';
import { planPrices, priceStatements, auditNote } from '../services/products/priceUpdate.js';
import * as restaurant from '../../shared/services/restaurant/index.js';

// Drop value ids that do not exist (e.g. deleted in another tab) instead of failing on a foreign key.
async function cleanInput(db, body, id = null) {
  const { options } = await getConfig(db);
  const { slugBase, ...data } = parseProduct(body, {
    extraKeys: (options.extra || []).map((item) => item.key),
    maxVariants: await variantCap(db),
  });
  data.slug = await uniqueSlug(db, 'products', slugBase, id);
  data.value_ids = await filters.existingValueIds(db, data.value_ids);
  // restaurant: a menu item is available or not; there is no stock to count
  const menu = await restaurant.menuStock(db, id, body.available);
  if (menu !== null) for (const variant of data.variants) variant.stock = menu;
  return data;
}

const app = new Hono();

app.get('/', async (context) => {
  const query = context.req.query();
  return context.json(
    await products.list(
      context.get('db'),
      {
        q: query.q?.trim(),
        category: query.category,
        quick: query.quick,
        page: Math.max(1, Number(query.page) || 1),
        limit: Math.min(50, Number(query.limit) || 20),
        sort: 'newest',
      },
      { cost: true },
    ),
  );
});

// ---- change many prices at once (Admin -> Products -> Update prices) ----
// Every product, and every variant, with its prices. A variant's price is null when it uses the product's.
const priceRows = async (db) => {
  const [prods, vars] = await Promise.all([
    db.all(
      `SELECT p.id, p.name, p.price, p.compare_at_price, p.cost_price, p.is_active, p.price_on_request, c.name AS category,
         (SELECT 1 FROM product_launch l WHERE l.product_id = p.id AND l.price_tba = 1) AS tba
       FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.archived_at IS NULL ORDER BY lower(p.name), p.id`,
    ),
    db.all(
      'SELECT id, product_id, size, color, price, cost_price, price_on_request FROM product_variants ORDER BY color, size',
    ),
  ]);
  const byProduct = new Map();
  for (const currentVar of vars)
    (
      byProduct.get(currentVar.product_id) ||
      byProduct.set(currentVar.product_id, []).get(currentVar.product_id)
    ).push(currentVar);
  return prods.flatMap((prod) => {
    const mine = byProduct.get(prod.id) || [];
    const head = {
      id: prod.id,
      variant_id: null,
      name: prod.name,
      variant: '',
      category: prod.category || '',
      active: !!prod.is_active,
      price: prod.price,
      compare_at_price: prod.compare_at_price ?? null,
      cost_price: prod.cost_price ?? null,
      tba: !!prod.tba,
      ask: !!prod.price_on_request,
    };
    // a product with one plain variant (no size or colour) has nothing to price separately
    const part = (item) => (item && item !== 'Standard' ? item : '');
    const shown = mine.filter(
      (item) => part(item.size) || part(item.color) || item.price != null || mine.length > 1,
    );
    return [
      head,
      ...shown.map((item) => ({
        id: prod.id,
        variant_id: item.id,
        name: prod.name,
        variant: [part(item.color), part(item.size)].filter(Boolean).join(' / ') || 'Standard',
        category: prod.category || '',
        active: !!prod.is_active,
        price: item.price ?? null,
        compare_at_price: null,
        cost_price: item.cost_price ?? null,
        tba: !!prod.tba,
        ask: !!prod.price_on_request || !!item.price_on_request,
      })),
    ];
  });
};
app.get('/prices', async (context) => context.json({ items: await priceRows(context.get('db')) }));
// body { changes: [{ product_id, variant_id?, price?, compare_at_price?, cost_price? }] }; ?dry=1 only checks and shows what would change.
// All or nothing: if any row is wrong, nothing is saved.
app.post('/prices', async (context) => {
  const db = context.get('db');
  const dry = context.req.query('dry') === '1';
  const plan = planPrices(await priceRows(db), (await context.req.json()).changes);
  const out = {
    counts: plan.counts,
    preview: plan.preview.slice(0, 500),
    more: Math.max(0, plan.preview.length - 500),
    errors: plan.errors,
    warnings: plan.warnings,
  };
  if (dry || plan.errors.length || !plan.edits.length) {
    context.set('auditSkip', true); // checking is not a change
    return context.json({ ...out, applied: false });
  }
  await db.batch(priceStatements(plan.edits));
  const note = auditNote(plan);
  context.set('auditSummary', note.summary);
  context.set('auditDetail', note.detail);
  return context.json({ ...out, applied: true });
});

app.get('/:id', async (context) => {
  const product = await products.findById(context.get('db'), context.req.param('id'));
  if (!product) throw notFound('Product not found');
  return context.json({ product });
});

// People who asked to hear when this upcoming product launches.
app.get('/:id/notify', async (context) =>
  context.json({ items: await notify.listFor(context.get('db'), context.req.param('id')) }),
);

// Email everyone still waiting for this product (it must be on sale and in stock).
app.post('/:id/notify/send', async (context) =>
  context.json({ notice: await notify.sendNow(context, context.req.param('id')) }),
);

app.post('/', async (context) => {
  const db = context.get('db');
  await limits.assertRoom(db, 'products');
  const data = await cleanInput(db, await context.req.json());
  const copied = await localizeList(context.env, data.images);
  data.images = copied.links;
  const product = await products.create(db, data);
  await limits.assertAfter(db, 'products', () => products.remove(db, product.id));
  return context.json({ product, imagesNotCopied: copied.failed }, 201);
});

app.put('/:id', async (context) => {
  const db = context.get('db');
  const id = context.req.param('id');
  const saved = await products.findById(db, id);
  if (!saved) throw notFound('Product not found');
  const data = await cleanInput(db, await context.req.json(), id);
  assertCan(context, productChanges(saved, data)); // staff: only the parts they may change (details, prices, variants, stock)
  const copied = await localizeList(context.env, data.images);
  data.images = copied.links;
  // people waiting for this product are emailed when the save makes it available, back in stock, or gives it a price
  const before = await notify.states(db, [id]);
  const product = await products.update(db, id, data);
  const notices = await notify.announce(context, before, await notify.states(db, [id]));
  return context.json({ product, notices, imagesNotCopied: copied.failed });
});

app.delete('/:id', async (context) => {
  const result = await products.remove(context.get('db'), context.req.param('id'));
  return context.json({ ok: true, archived: result === 'archived' });
});

export default app;
