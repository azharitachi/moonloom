// "Tell me when it is back" and launch notices: sign-ups, who to tell, sending.
import { HttpError, badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import * as validate from '../../lib/validate.js';
import * as products from '../../repos/productRepo.js';
import { queueProductEmails } from '../email/index.js';
import { isHidden, isUpcoming } from './launch.js';

// "Tell me when it launches / is back in stock". One waiting list per product. Addresses are counted per network address
// (the table the order tracking page uses, with a prefix) so the form cannot be used to flood a product with made-up emails.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRIES = 10;
const MAX_PER_PRODUCT = 5000;

async function guard(db, ip) {
  if (!ip) return;
  const key = `notify:${ip}`;
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const number = Number(
    (
      await db.first('SELECT COUNT(*) AS n FROM track_attempts WHERE ip = ? AND at >= ?', [
        key,
        since,
      ])
    )?.n || 0,
  );
  if (number >= MAX_TRIES)
    throw new HttpError(429, 'Too many tries. Please wait a few minutes and try again.');
  await db.run('INSERT INTO track_attempts (ip, at) VALUES (?, ?)', [key, nowIso()]);
}

export async function subscribe(db, slug, accountEmail, ip = '') {
  await guard(db, ip);
  const product = await products.findBySlug(db, slug);
  const waiting =
    product &&
    product.is_active &&
    !isHidden(product.launch) &&
    (isUpcoming(product.launch) || Number(product.total_stock) <= 0);
  if (!waiting) throw notFound('This product is on sale and in stock');
  const email = validate.email(accountEmail);
  const have = Number(
    (await db.first('SELECT COUNT(*) AS n FROM product_notify WHERE product_id = ?', [product.id]))
      ?.n || 0,
  );
  if (have >= MAX_PER_PRODUCT) throw new HttpError(429, 'This list is full.');
  // asking twice is fine: the same answer, no duplicate row
  await db.run(
    'INSERT INTO product_notify (id, product_id, email, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (product_id, email) DO NOTHING',
    [newId(), product.id, email, nowIso()],
  );
  return { ok: true };
}

export const listFor = (db, productId) =>
  db.all('SELECT email, created_at FROM product_notify WHERE product_id = ? ORDER BY created_at', [
    productId,
  ]);

// ---- telling people when something changes ------------------------------------------------------------------------
// Only the admin saving a product (or an import) can cause this: nothing is scheduled. Before and after a save we look at
// the products that have someone waiting, and compare:
//   upcoming  -> on sale (and in stock)       : "now available"        (the list is emptied once they are told)
//   sold out  -> in stock                     : "back in stock"        (the list is emptied)
//   price "to be announced" -> a price        : "price announced"      (the list is kept: the product is still not on sale)

// What matters about the products that have a waiting list (all of them, or only `ids`).
export async function states(db, ids = null) {
  const waiting = (await db.all('SELECT DISTINCT product_id FROM product_notify'))
    .map((item) => item.product_id)
    .filter((id) => !ids || ids.includes(id));
  const out = new Map();
  for (const id of waiting) {
    const byId = await products.findById(db, id, { cost: false });
    if (!byId) continue;
    out.set(id, {
      id,
      name: byId.name,
      slug: byId.slug,
      price: byId.price,
      image: byId.images?.[0] || '',
      active: byId.is_active,
      upcoming: isUpcoming(byId.launch),
      priceTba: isUpcoming(byId.launch) && !!byId.launch?.price_tba,
      stock: Number(byId.total_stock) || 0,
    });
  }
  return out;
}

function eventsBetween(before, after) {
  const out = [];
  for (const [id, value] of after) {
    const other = before.get(id);
    if (!other || !value.active) continue;
    if (other.upcoming && !value.upcoming && value.stock > 0)
      out.push({ kind: 'product_available', product: value, clear: true });
    else if (!other.upcoming && !value.upcoming && other.stock <= 0 && value.stock > 0)
      out.push({ kind: 'product_restocked', product: value, clear: true });
    else if (other.priceTba && value.upcoming && !value.priceTba)
      out.push({ kind: 'product_price_announced', product: value, clear: false });
  }
  return out;
}

async function send(item, { kind, product, clear }) {
  const db = item.get('db');
  const emails = (await listFor(db, product.id)).map((entry) => entry.email);
  if (!emails.length) return { kind, product: product.name, sending: 0, waiting: 0 };
  const sending = await queueProductEmails(item, kind, product, emails, {
    onSent: clear
      ? (email) =>
          db.run('DELETE FROM product_notify WHERE product_id = ? AND email = ?', [
            product.id,
            email,
          ])
      : undefined,
  });
  return {
    kind,
    product: product.name,
    sending: sending ?? 0,
    waiting: emails.length,
    off: sending === null,
  };
}

// Called by the admin routes after a change. Returns what happened, so the admin screen can say so.
export async function announce(item, before, after) {
  const results = [];
  for (const ev of eventsBetween(before, after)) results.push(await send(item, ev));
  return results;
}

// The "Send email now" button: tells everyone still waiting for a product that can be bought right now.
export async function sendNow(item, productId) {
  const [after] = [...(await states(item.get('db'), [productId])).values()];
  if (!after) throw notFound('Nobody is waiting for this product');
  if (!after.active || after.upcoming || after.stock <= 0)
    throw badRequest(
      'Mark the product as available, with stock, before you email the people waiting.',
    );
  return send(item, { kind: 'product_available', product: after, clear: true });
}
