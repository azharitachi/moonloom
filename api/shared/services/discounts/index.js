// Works out promotions: which are live, the price of a product or cart line, and the deals shown to shoppers.
import { nowIso } from '../../lib/ids.js';
import { cached } from '../../lib/memo.js';
import * as repo from '../../repos/discountRepo.js';
import { bestItemOffer, isLive, quote } from './engine.js';
import { UPCOMING_SQL } from '../products/launch.js';
import { parseExtra } from '../../lib/options.js';

// Promotions that are live right now and apply by themselves (no code needed).
export async function automaticNow(db, now = nowIso()) {
  return (await repo.listAll(db)).filter((item) => !item.code && isLive(item, now));
}

const parseImages = (raw) => {
  try {
    return JSON.parse(raw || '[]');
  } catch {
    return [];
  }
};

// Products + variants a promotion mentions, shaped for bundle cards.
const productsFor = (db, ids) =>
  ids.length
    ? cached(db, `bundle-products:${[...ids].sort().join(',')}`, () => loadProductsFor(db, ids))
    : new Map();

async function loadProductsFor(db, ids) {
  const marks = ids.map(() => '?').join(',');
  const [products, variants] = await Promise.all([
    db.all(
      `SELECT p.id, p.name, p.slug, p.price, p.images FROM products p LEFT JOIN product_launch l ON l.product_id = p.id WHERE p.is_active = 1 AND p.price_on_request = 0 AND NOT ${UPCOMING_SQL} AND p.id IN (${marks})`,
      [nowIso(), ...ids],
    ),
    db.all(
      `SELECT id, product_id, size, color, extra, stock, price FROM product_variants WHERE product_id IN (${marks}) ORDER BY color, size`,
      ids,
    ),
  ]);
  return new Map(
    products.map((product) => [
      product.id,
      {
        ...product,
        images: parseImages(product.images),
        variants: variants.filter((variant) => variant.product_id === product.id),
      },
    ]),
  );
}

// A bundle as the shop shows it: members, their variants, and what you pay vs. buying separately.
async function bundleCards(db, bundles, autos) {
  const map = await productsFor(db, [
    ...new Set(bundles.flatMap((bundle) => bundle.items.map((item) => item.product_id))),
  ]);
  const cards = [];
  for (const bundle of bundles) {
    const items = [];
    let ok = true;
    for (const it of bundle.items) {
      const product = map.get(it.product_id);
      const pool =
        product?.variants.filter(
          (variant) => variant.stock >= it.qty && (!it.variant_id || variant.id === it.variant_id),
        ) || [];
      if (!product || !pool.length) {
        ok = false;
        break;
      }
      const variants = pool.map((item) => ({
        id: item.id,
        size: item.size,
        color: item.color,
        extra: parseExtra(item.extra),
        stock: item.stock,
        price: bestItemOffer(autos, product.id, item.id, item.price ?? product.price).price,
      }));
      items.push({
        product_id: product.id,
        name: product.name,
        slug: product.slug,
        image: product.images[0] || '',
        qty: it.qty,
        variant_id: it.variant_id,
        variants,
      });
    }
    if (!ok) continue; // a member is sold out: do not advertise the bundle
    const regular = items.reduce(
      (total, item) =>
        total + Math.min(...item.variants.map((variant) => variant.price)) * item.qty,
      0,
    );
    const price =
      bundle.type === 'fixed'
        ? bundle.value
        : bundle.type === 'percent'
          ? Math.round((regular * (100 - bundle.value)) / 100)
          : regular - bundle.value;
    if (price >= regular) continue;
    cards.push({
      id: bundle.id,
      name: bundle.name,
      description: bundle.description,
      badge: bundle.badge,
      video_url: bundle.video_url || '',
      ends_at: bundle.ends_at,
      items,
      regular_price: regular,
      bundle_price: Math.max(1, price),
      save: regular - Math.max(1, price),
    });
  }
  return cards;
}

// Product page extras: each variant's sale price, the active deal, and bundles that include this product.
export async function decorateProduct(db, product) {
  const autos = await automaticNow(db);
  let deal = null;
  for (const variant of product.variants) {
    const reg = variant.price ?? product.price;
    const currentBestItemOffer = bestItemOffer(autos, product.id, variant.id, reg);
    variant.regular_price = reg;
    variant.sale_price = currentBestItemOffer.price;
    if (currentBestItemOffer.discount && (!deal || currentBestItemOffer.price < deal.price))
      deal = { price: currentBestItemOffer.price, ...dealInfo(currentBestItemOffer.discount) };
  }
  product.deal = deal && {
    id: deal.id,
    name: deal.name,
    badge: deal.badge,
    ends_at: deal.ends_at,
    description: deal.description,
  };
  const bundles = autos.filter(
    (auto) => auto.kind === 'bundle' && auto.items.some((item) => item.product_id === product.id),
  );
  product.bundles = await bundleCards(db, bundles, autos);
  return product;
}

export const dealInfo = (discount) => ({
  id: discount.id,
  name: discount.name,
  badge: discount.badge,
  ends_at: discount.ends_at,
  description: discount.description,
});

// Everything the Deals page needs.
export async function publicDeals(db) {
  const autos = await automaticNow(db);
  const meta = (data) => ({
    ...dealInfo(data),
    kind: data.kind,
    type: data.type,
    value: data.value,
    min_order: data.min_order,
    starts_at: data.starts_at,
    video_url: data.video_url || '',
  });
  return {
    promotions: autos
      .filter((auto) => auto.kind !== 'bundle')
      .map((auto) => ({
        ...meta(auto),
        product_ids: [...new Set(auto.items.map((item) => item.product_id))],
      })),
    bundles: await bundleCards(
      db,
      autos.filter((auto) => auto.kind === 'bundle'),
      autos,
    ),
  };
}

// Prices cart lines with every promotion that applies (plus the code the shopper typed).
export async function quoteLines(db, lines, code) {
  const all = await repo.listAll(db);
  return quote({ lines, discounts: all, code, now: nowIso() });
}
