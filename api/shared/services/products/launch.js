// Upcoming ("coming soon") products. One place decides what "upcoming" means, so the shop, the cart and checkout agree.
//
// A product has a row in product_launch while it is upcoming. Two kinds:
//   - price announced : the shop shows the price, but the product cannot be bought yet
//   - price to be announced (price_tba) : the shop hides the price entirely
// It goes on sale by itself when launch_at passes. With no launch_at the date is "to be announced" and it stays upcoming
// until the seller turns "coming soon" off. A product whose price is still "to be announced" never goes on sale by itself
// (it would have no price): the seller must set the price and turn "coming soon" off.
import { badRequest } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import * as validate from '../../lib/validate.js';

// SQL twin of isUpcoming(), for queries that join product_launch as `l` (pass nowIso() for the ?).
export const UPCOMING_SQL =
  '(l.product_id IS NOT NULL AND (l.price_tba = 1 OR l.launch_at IS NULL OR l.launch_at > ?))';

// `launch` = { launch_at, price_tba, teaser } or null.
export function isUpcoming(launch, now = nowIso()) {
  if (!launch) return false;
  return !!launch.price_tba || !launch.launch_at || launch.launch_at > now;
}

// Upcoming and set to stay hidden until launch: the shop pretends it does not exist.
export const isHidden = (launch, now = nowIso()) => isUpcoming(launch, now) && !launch.teaser;

export const toIso = (value, name = 'Launch date') => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest(`${name} is not a valid date`);
  return date.toISOString();
};

// Admin form / API body -> { launch_at, price_tba, teaser } or null (a normal product).
export function parseLaunch(body) {
  if (!validate.flag(body.upcoming)) return null;
  return {
    launch_at: toIso(body.launch_at),
    price_tba: validate.flag(body.price_tba),
    teaser: body.teaser === undefined || body.teaser === null ? 1 : validate.flag(body.teaser),
  };
}

export const launchStatements = (productId, launch) => [
  ['DELETE FROM product_launch WHERE product_id = ?', [productId]],
  ...(launch
    ? [
        [
          'INSERT INTO product_launch (product_id, launch_at, price_tba, teaser) VALUES (?, ?, ?, ?)',
          [productId, launch.launch_at, launch.price_tba, launch.teaser],
        ],
      ]
    : []),
];

// What a shopper may be told about an upcoming product: no price when it is not announced, no stock.
export function shopperView(product, now = nowIso()) {
  const { launch } = product;
  const upcoming = isUpcoming(launch, now);
  const out = {
    ...product,
    upcoming,
    launch_at: upcoming ? launch.launch_at : null,
    price_tba: upcoming && !!launch.price_tba,
  };
  delete out.launch;
  // "contact for price": a variant (or the whole product) has no price to show. It is on sale only as an enquiry.
  const asks = (variant) => !!out.price_on_request || !!variant.price_on_request;
  if (out.variants?.some(asks) || out.price_on_request) {
    out.variants = out.variants.map((variant) =>
      asks(variant)
        ? {
            ...variant,
            price: null,
            sale_price: null,
            regular_price: null,
            price_on_request: true,
            stock: Math.max(1, variant.stock), // nothing is counted or sold: it must not look sold out
          }
        : variant,
    );
    out.price_on_request =
      !!out.price_on_request || out.variants.every((variant) => variant.price_on_request);
    if (out.price_on_request) {
      out.price = null;
      out.compare_at_price = null;
      out.deal = null;
      out.bundles = [];
      out.total_stock = Math.max(1, out.total_stock || 0);
    }
  }
  if (upcoming) {
    out.total_stock = 0;
    if (out.price_tba) {
      out.price = null;
      out.compare_at_price = null;
      if (out.variants)
        out.variants = out.variants.map((variant) => ({ ...variant, price: null, stock: 0 }));
    } else if (out.variants)
      out.variants = out.variants.map((variant) => ({ ...variant, stock: 0 }));
  }
  return out;
}
