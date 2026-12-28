// Loads every visible product with its price, promotions, variants and filter values into memory (the normal mode, and the source for the large-shop index).
import * as categoryRepo from '../../../shared/repos/categoryRepo.js';
import * as filterRepo from '../../../shared/repos/filterRepo.js';
import { bestItemOffer } from '../../../shared/services/discounts/engine.js';
import { automaticNow, dealInfo } from '../../../shared/services/discounts/index.js';
import { isHidden, isUpcoming } from '../../../shared/services/products/launch.js';
import { getRxMode } from '../../../shared/services/rx/index.js';
import { parseExtra } from '../../../shared/lib/options.js';
import { slugify } from '../../../shared/lib/slug.js';
import { totals as reviewTotals } from '../../../shared/services/reviews/index.js';
import { remember } from '../../../shared/lib/memo.js';

// What a product's reviews add up to: how many, the average (one decimal), and a score for "top rated" that
// does not let one lucky 5-star review beat a product with fifty good ones (a few neutral 3-star reviews are added to every product).
const PRIOR = { stars: 3, weight: 2 };
export const ratingOf = (reviews, stars) => ({
  review_count: reviews,
  rating: reviews ? Math.round((stars / reviews) * 10) / 10 : 0,
  rating_score: (stars + PRIOR.stars * PRIOR.weight) / (reviews + PRIOR.weight),
});

const parseImages = (raw) => {
  try {
    return JSON.parse(raw || '[]');
  } catch {
    return [];
  }
};

// Loads everything the storefront search needs in 5 queries and shapes it for in-memory filtering.
// Fine for catalogs up to a few thousand products; swap for SQL if you outgrow it.
// The result is shared between requests while the store's data version is unchanged (see lib/memo.js), so callers must not change it.
export const loadCatalog = (db) => remember('catalog', db.cache || {}, () => buildCatalog(db));

export async function buildCatalog(db) {
  const [filters, rows, variants, pairs, categories, deals, rxMode, rxRows, codes, ratings] =
    await Promise.all([
      filterRepo.listAll(db, { activeOnly: true }),
      db.all(
        `SELECT p.id, p.name, p.slug, p.description, p.price, p.compare_at_price, p.images,
              p.is_featured, p.price_on_request, p.created_at, c.slug AS category_slug, c.name AS category_name,
              l.product_id AS launch_flag, l.launch_at, l.price_tba AS launch_price_tba, l.teaser AS launch_teaser
       FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN product_launch l ON l.product_id = p.id
       WHERE p.is_active = 1 AND c.is_active = 1`,
      ),
      db.all(
        'SELECT id, product_id, size, color, sku, extra, stock, price, price_on_request FROM product_variants',
      ),
      db.all('SELECT product_id, value_id FROM product_filter_values'),
      categoryRepo.list(db, { activeOnly: true }),
      automaticNow(db),
      getRxMode(db),
      db.all('SELECT product_id FROM product_rx').catch(() => []),
      db.all('SELECT variant_id, barcode FROM variant_barcodes').catch(() => []), // what a scanner reads (the table may not exist in an old store)
      reviewTotals(db),
    ]);
  const rxIds = rxMode.enabled ? new Set(rxRows.map((rxRow) => rxRow.product_id)) : new Set(); // a flag only counts while prescriptions are switched on

  // custom filter value lookup: value id -> { filterSlug, slug, label }
  const valueInfo = new Map();
  for (const filter of filters.filter((currentFilter) => currentFilter.type === 'custom')) {
    for (const value of filter.values)
      valueInfo.set(value.id, { filterSlug: filter.slug, slug: value.slug, label: value.label });
  }

  // Upcoming products: shown as "coming soon" (or left out entirely when the seller chose to keep them hidden until launch).
  const now = new Date().toISOString();
  const visible = rows.flatMap((row) => {
    const {
      launch_flag: flag,
      launch_at: at,
      launch_price_tba: tba,
      launch_teaser: teaser,
      ...rest
    } = row;
    const launch =
      flag == null
        ? null
        : {
            launch_at: at || null,
            price_tba: Number(tba) || 0,
            teaser: teaser == null ? 1 : Number(teaser),
          };
    if (isHidden(launch, now)) return [];
    const upcoming = isUpcoming(launch, now);
    return [
      {
        ...rest,
        upcoming,
        launch_at: upcoming ? launch.launch_at : null,
        price_tba: upcoming && !!launch.price_tba,
      },
    ];
  });
  const byProduct = new Map(
    visible.map((item) => [
      item.id,
      {
        ...item,
        images: parseImages(item.images),
        is_featured: !!item.is_featured,
        rx_required: rxIds.has(item.id),
        variants: [],
        values: {}, // filterSlug -> Set(valueSlug)
        valueLabels: [],
      },
    ]),
  );

  for (const row of ratings) {
    const product = byProduct.get(row.product_id);
    if (product) Object.assign(product, ratingOf(Number(row.n), Number(row.stars)));
  }
  for (const variant of variants)
    byProduct
      .get(variant.product_id)
      ?.variants.push({ ...variant, extra: parseExtra(variant.extra) });
  // Extra product options (Material, Style...): the values a shopper can pick are the ones in-stock variants really have.
  // They are shaped like a custom filter (product.values[key] = Set of value slugs) so the same filtering and counting works.
  for (const filter of filters.filter((currentFilter) => currentFilter.type === 'option')) {
    const used = new Map(); // slug -> label
    for (const item of byProduct.values()) {
      for (const variant of item.variants) {
        const label = variant.extra[filter.slug];
        if (!label || variant.stock <= 0) continue;
        const slug = slugify(label);
        used.set(slug, label);
        (item.values[filter.slug] ||= new Set()).add(slug);
      }
    }
    const configured = filter.values.map((value) => ({ ...value, slug: slugify(value.label) }));
    const known = new Set(configured.map((item) => item.slug));
    filter.values = [
      ...configured,
      ...[...used]
        .filter(([slug]) => !known.has(slug))
        .sort((left, right) => left[1].localeCompare(right[1]))
        .map(([slug, label]) => ({ id: slug, label, slug, swatch: null })),
    ];
  }
  for (const pair of pairs) {
    const info = valueInfo.get(pair.value_id);
    const product = byProduct.get(pair.product_id);
    if (!info || !product) continue; // inactive filter or hidden product
    (product.values[info.filterSlug] ||= new Set()).add(info.slug);
    product.valueLabels.push(info.label);
  }

  const products = [...byProduct.values()];
  // Variants can have their own price, and a live promotion can cut it further. Listing, sorting and
  // filtering use the cheapest option ("from" price). A strike-through shows the regular price of that
  // option; the admin's compare-at price is only kept when the cheapest option is the base product price.
  for (const product of products) {
    product.deal = null;
    if (product.price_tba) {
      product.price = null;
      product.price_max = null;
      product.compare_at_price = null;
      continue;
    } // price not announced: nothing to show, sort or filter on
    // "contact for price": a variant (or the whole product) with no price. Cards and sorting use the variants that do have one.
    const asks = (variant) => !!product.price_on_request || !!variant.price_on_request;
    const quoted = product.variants.filter(asks);
    product.price_on_request =
      !!product.price_on_request ||
      (quoted.length > 0 && quoted.length === product.variants.length);
    product.some_on_request = quoted.length > 0 && !product.price_on_request;
    if (product.price_on_request) {
      product.price = null;
      product.price_max = null;
      product.compare_at_price = null;
      continue;
    }
    if (!product.variants.length) {
      product.price_max = product.price;
      continue;
    }
    const rows = product.variants
      .filter((variant) => !asks(variant))
      .map((variant) => {
        const regular = variant.price ?? product.price;
        return {
          regular,
          ...bestItemOffer(product.upcoming ? [] : deals, product.id, variant.id, regular),
        }; // no promotions on products that are not on sale yet
      });
    const best = rows.reduce((accumulator, row) =>
      row.price < accumulator.price ? row : accumulator,
    );
    product.price_max = Math.max(...rows.map((row) => row.price));
    if (best.discount) {
      product.compare_at_price = best.regular;
      product.deal = dealInfo(best.discount);
    } else if (best.price !== product.price) product.compare_at_price = null;
    product.price = best.price;
    product.deal_ids = [
      ...new Set(rows.filter((row) => row.discount).map((row) => row.discount.id)),
    ];
  }
  const barcodes = new Map(); // variant id -> its barcodes
  for (const code of codes)
    (barcodes.get(code.variant_id) || barcodes.set(code.variant_id, []).get(code.variant_id)).push(
      code.barcode,
    );
  for (const product of products) {
    // What a shopper (or a cashier) can type: the product, its category and filter values, and every variant's SKU, barcodes,
    // size, colour and extra options (a colour that exists only as a variant is found too).
    const variantWords = product.variants.flatMap((variant) => [
      variant.sku,
      ...(barcodes.get(variant.id) || []),
      variant.size === 'Standard' ? '' : variant.size,
      variant.color,
      ...Object.values(variant.extra || {}),
    ]);
    product.searchText = [
      product.name,
      product.description,
      product.category_name,
      ...product.valueLabels,
      ...variantWords,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    // Only the first words of the description are shown on a card, and search uses searchText: do not keep the whole text in memory.
    product.snippet = (product.description || '').slice(0, 140);
    product.description = null;
    product.valueLabels = null;
  }
  return { filters, categories, products, sortedCache: new Map() };
}
