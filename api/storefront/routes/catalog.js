// Shopper: categories, product listing and search, one product, similar and also-viewed products.
import { Hono } from 'hono';
import { notFound, readJson } from '../../shared/lib/http.js';
import * as categories from '../../shared/repos/categoryRepo.js';
import * as productFilters from '../../shared/repos/productFilterRepo.js';
import * as products from '../../shared/repos/productRepo.js';
import { catalogFilters, searchCatalog, similarCards } from '../services/catalog/search.js';
import { decorateProduct } from '../../shared/services/discounts/index.js';
import { isHidden, isUpcoming, shopperView } from '../../shared/services/products/launch.js';
import { getRxMode } from '../../shared/services/rx/index.js';
import * as reviews from '../../shared/services/reviews/index.js';
import * as recommend from '../services/products/recommend.js';
import * as notify from '../../shared/services/products/notify.js';
import { requireAuth } from '../../shared/middleware/auth.js';
import { clientIp } from '../../shared/middleware/appGuard.js';

const app = new Hono();

app.get('/categories', async (context) =>
  context.json({ items: await categories.list(context.get('db'), { activeOnly: true }) }),
);

// Products + live facet counts for the filters the admin enabled.
app.get('/products', async (context) =>
  context.json(await searchCatalog(context.get('db'), context.req.query())),
);

app.get('/products/:slug', async (context) => {
  const db = context.get('db');
  const product = await products.findBySlug(db, context.req.param('slug'));
  if (!product || !product.is_active || isHidden(product.launch))
    throw notFound('Product not found');
  const upcoming = isUpcoming(product.launch);
  // These do not depend on each other, so they run together. The filters come from the cached catalog.
  const [rx, attributes, filters] = await Promise.all([
    getRxMode(db),
    productFilters.attributesFor(db, product.id),
    catalogFilters(db),
  ]);
  product.rx_required = !!product.rx_required && rx.enabled; // a flag only counts while prescriptions are on
  product.attributes = attributes;
  // color name -> hex, so the product page can draw swatches the admin configured
  const colorFilter = filters.find((filter) => filter.type === 'color');
  product.swatches = Object.fromEntries(
    (colorFilter?.values || []).map((value) => [value.label.toLowerCase(), value.swatch]),
  );
  if (upcoming) {
    // not on sale yet: no promotions, no bundles, no stock, and no price at all when it has not been announced
    product.deal = null;
    product.bundles = [];
  } else await decorateProduct(db, product);
  product.reviews = await reviews.summaryOf(db, product.id);
  return context.json({ product: shopperView(product) });
});

// "People who viewed this also viewed": the page reports a view, and asks for the products other visitors looked at too.
app.post('/products/:slug/view', async (context) => {
  const body = await context.req.json().catch(() => ({}));
  await recommend.recordView(context.get('db'), context.req.param('slug'), body.visitor);
  return context.json({ ok: true }, 201);
});
app.get('/products/:slug/also-viewed', async (context) =>
  context.json(
    await recommend.alsoViewed(
      context.get('db'),
      context.req.param('slug'),
      Number(context.req.query('limit')),
    ),
  ),
);

// Products like this one (same category, filters, price and words), for the "Similar products" row.
app.get('/products/:slug/similar', async (context) => {
  context.header('Cache-Control', 'public, max-age=60');
  return context.json(
    await similarCards(
      context.get('db'),
      context.req.param('slug'),
      Number(context.req.query('limit')),
    ),
  );
});

// Reviews: anyone can read; a guest types a name, a signed-in shopper's name comes from the account. Limits are in the service.
app.get('/products/:slug/reviews', async (context) =>
  context.json(
    await reviews.forProduct(context.get('db'), context.req.param('slug'), context.req.query()),
  ),
);
app.post('/products/:slug/reviews', async (context) =>
  context.json(
    {
      review: await reviews.create(
        context.get('db'),
        { slug: context.req.param('slug'), user: context.get('user'), ip: clientIp(context) },
        await readJson(context),
      ),
    },
    201,
  ),
);

// "Tell me when it launches": the shopper leaves an email for an upcoming product.
// Only signed-in shoppers can ask: the email is the one on their account, so nobody can sign up someone else's address.
app.post('/products/:slug/notify', requireAuth, async (context) =>
  context.json(
    await notify.subscribe(
      context.get('db'),
      context.req.param('slug'),
      context.get('user').email,
      clientIp(context),
    ),
    201,
  ),
);

export default app;
