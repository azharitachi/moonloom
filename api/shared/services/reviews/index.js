// Product reviews: a star rating and a comment. Signed-in shoppers use their account name, guests type one.
// Limits per writer (the account, or the network address for a guest) keep the page from being flooded.
import { HttpError, badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import * as validate from '../../lib/validate.js';
import * as products from '../../repos/productRepo.js';
import { isHidden, isUpcoming } from '../products/launch.js';

export const LIMITS = {
  perHour: 3, // reviews one writer can post in an hour, on any products
  perDay: 10,
  guestRepeatHours: 24, // a guest reviews the same product once a day; a signed-in shopper once, ever
  pageSize: 10,
};
const HOUR = 3600 * 1000;
const SORTS = {
  newest: 'created_at DESC',
  highest: 'rating DESC, created_at DESC',
  lowest: 'rating ASC, created_at DESC',
};

// Links are the usual spam in reviews, so none are accepted.
const hasLink = (value) => /(https?:\/\/|www\.|\.(com|net|org|pk)\b)/i.test(value);

const count = async (db, sql, args) => Number((await db.first(sql, args))?.n || 0);

async function guard(db, client, productId, signedIn) {
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  const recent = (ms) =>
    count(db, 'SELECT COUNT(*) AS n FROM product_reviews WHERE client = ? AND created_at >= ?', [
      client,
      ago(ms),
    ]);
  if ((await recent(HOUR)) >= LIMITS.perHour)
    throw new HttpError(
      429,
      `You can post ${LIMITS.perHour} reviews an hour. Please try again later.`,
    );
  if ((await recent(24 * HOUR)) >= LIMITS.perDay)
    throw new HttpError(
      429,
      `You can post ${LIMITS.perDay} reviews a day. Please try again tomorrow.`,
    );
  const since = signedIn ? '' : ' AND created_at >= ?';
  const again = await count(
    db,
    `SELECT COUNT(*) AS n FROM product_reviews WHERE client = ? AND product_id = ?${since}`,
    signedIn ? [client, productId] : [client, productId, ago(LIMITS.guestRepeatHours * HOUR)],
  );
  if (again)
    throw new HttpError(
      429,
      signedIn
        ? 'You have already reviewed this product.'
        : 'You have already reviewed this product today.',
    );
}

// who is writing: the account (name from the account), or a guest (name typed)
async function writer(db, user, ip, body) {
  if (user) {
    const account = await db.first('SELECT name FROM users WHERE id = ?', [user.id]);
    if (account) return { userId: user.id, author: account.name, client: `u:${user.id}` };
  }
  return {
    userId: null,
    author: validate.text(body.name, 'Name', { min: 2, max: 40 }),
    client: `ip:${ip || 'unknown'}`,
  };
}

const boughtBefore = async (db, userId, productId) =>
  !!userId &&
  (await count(
    db,
    `SELECT COUNT(*) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.user_id = ? AND i.product_id = ? AND o.status <> 'cancelled'`,
    [userId, productId],
  )) > 0;

export async function create(db, { slug, user, ip }, body) {
  const product = await products.findBySlug(db, slug);
  if (!product || !product.is_active || isHidden(product.launch))
    throw notFound('Product not found');
  if (isUpcoming(product.launch)) throw badRequest('This product is not on sale yet.');
  const who = await writer(db, user, ip, body);
  const rating = validate.int(body.rating, 'Rating', { min: 1, max: 5 });
  const comment = validate.text(body.comment, 'Review', { min: 5, max: 1000 });
  if (hasLink(comment) || hasLink(who.author))
    throw badRequest('Links are not allowed in reviews.');
  await guard(db, who.client, product.id, !!who.userId);
  const review = {
    id: newId(),
    verified: (await boughtBefore(db, who.userId, product.id)) ? 1 : 0,
    created_at: nowIso(),
  };
  await db.run(
    `INSERT INTO product_reviews (id, product_id, user_id, author, rating, comment, verified, client, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      review.id,
      product.id,
      who.userId,
      who.author,
      rating,
      comment,
      review.verified,
      who.client,
      review.created_at,
    ],
  );
  return {
    id: review.id,
    author: who.author,
    rating,
    comment,
    verified: !!review.verified,
    created_at: review.created_at,
  };
}

// How many reviews a product has, the average, and how many gave each star.
export async function summaryOf(db, productId) {
  const bars = await db.all(
    'SELECT rating, COUNT(*) AS n FROM product_reviews WHERE product_id = ? AND hidden = 0 GROUP BY rating',
    [productId],
  );
  const stars = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const bar of bars) stars[bar.rating] = Number(bar.n);
  const total = Object.values(stars).reduce((sum, number) => sum + number, 0);
  const sum = Object.entries(stars).reduce((acc, [star, number]) => acc + Number(star) * number, 0);
  return { count: total, average: total ? Math.round((sum / total) * 10) / 10 : 0, stars };
}

// The page of reviews for a product, newest first unless asked otherwise.
export async function forProduct(db, slug, query = {}) {
  const product = await products.findBySlug(db, slug);
  if (!product || !product.is_active || isHidden(product.launch))
    throw notFound('Product not found');
  const summary = await summaryOf(db, product.id);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const items = await db.all(
    `SELECT id, author, rating, comment, verified, created_at FROM product_reviews
     WHERE product_id = ? AND hidden = 0 ORDER BY ${SORTS[query.sort] || SORTS.newest} LIMIT ? OFFSET ?`,
    [product.id, LIMITS.pageSize, (page - 1) * LIMITS.pageSize],
  );
  return {
    summary,
    items: items.map((item) => ({ ...item, verified: !!item.verified })),
    page,
    hasMore: page * LIMITS.pageSize < summary.count,
  };
}

// For the shop: every product's review count and total stars, to show stars on cards and sort by rating.
export const totals = (db) =>
  db
    .all(
      'SELECT product_id, COUNT(*) AS n, SUM(rating) AS stars FROM product_reviews WHERE hidden = 0 GROUP BY product_id',
    )
    .catch(() => []); // a store that has not been updated yet has no table

// ---- admin ---------------------------------------------------------------------------------------------------

const PAGE = 25;
export async function listAdmin(db, query = {}) {
  const where = [];
  const args = [];
  if (query.status === 'visible') where.push('r.hidden = 0');
  if (query.status === 'hidden') where.push('r.hidden = 1');
  const needle = String(query.q || '')
    .trim()
    .toLowerCase();
  if (needle) {
    where.push('(LOWER(r.author) LIKE ? OR LOWER(r.comment) LIKE ? OR LOWER(p.name) LIKE ?)');
    args.push(`%${needle}%`, `%${needle}%`, `%${needle}%`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = await count(
    db,
    `SELECT COUNT(*) AS n FROM product_reviews r JOIN products p ON p.id = r.product_id ${clause}`,
    args,
  );
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const items = await db.all(
    `SELECT r.id, r.author, r.rating, r.comment, r.verified, r.hidden, r.created_at, r.user_id,
            p.name AS product_name, p.slug AS product_slug
     FROM product_reviews r JOIN products p ON p.id = r.product_id ${clause}
     ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
    [...args, PAGE, (page - 1) * PAGE],
  );
  return { items, total, page, pageSize: PAGE };
}

export async function setHidden(db, id, hidden) {
  if (!(await db.first('SELECT id FROM product_reviews WHERE id = ?', [id])))
    throw notFound('Review not found');
  await db.run('UPDATE product_reviews SET hidden = ? WHERE id = ?', [hidden ? 1 : 0, id]);
  return { ok: true };
}

export async function remove(db, id) {
  await db.run('DELETE FROM product_reviews WHERE id = ?', [id]);
  return { ok: true };
}
