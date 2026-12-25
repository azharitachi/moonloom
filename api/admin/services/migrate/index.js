// Moving a shop here from another platform. A "source" knows how to read one platform; everything after that is shared.
//
// A source is { id, name, blurb, fields, entities, test(creds, env), pages: { products(creds, env, cursor, opts), orders(...) } }
// and returns plain records:
//   product { source_id, name, slug, description, category, category_image, active, images[], variants[{ sku, barcode, price,
//             compare_at, cost, stock, options{} }] }
//   order   { source_id, number, created_at, status, name, email, phone, address, city, note, payment_method, paid, subtotal,
//             shipping, discount, total, coupon, tracking, items[{ name, sku, qty, price, original_price, options{} }] }
// To add another platform (WooCommerce, Daraz, a CSV...), write one file in ./sources and list it below.
import { badRequest, notFound } from '../../../shared/lib/http.js';
import shopify from './sources/shopify.js';
import { importOrders } from './orders.js';
import { importProducts } from './products.js';

const SOURCES = { [shopify.id]: shopify };
export const list = () =>
  Object.values(SOURCES).map(({ id, name, blurb, fields, entities }) => ({
    id,
    name,
    blurb,
    fields,
    entities,
  }));
const get = (id) =>
  SOURCES[id] ||
  (() => {
    throw notFound('Unknown source');
  })();

export const test = (id, creds, env, fetchFn) => get(id).test(creds, env, fetchFn);

// One page: read it from the source, save it (or only check it when `dry`). The screen calls this until `next` is empty.
export async function runPage(db, env, id, { creds, entity, cursor, dry, rate }, fetchFn) {
  const src = get(id);
  if (!src.entities.includes(entity)) throw badRequest('This source cannot bring that over.');
  const result = Number(rate) > 0 ? Number(rate) : 1;
  const page = await src.pages[entity](creds, env, cursor || null, { rate: result }, fetchFn);
  const out =
    entity === 'products'
      ? await importProducts(db, page.records, { dry })
      : await importOrders(db, page.records, { dry });
  return { entity, next: page.next, read: page.records.length, ...out };
}
