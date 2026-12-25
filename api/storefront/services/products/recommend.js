// "People also viewed": records views and finds the products viewed together.
import { nowIso } from '../../../shared/lib/ids.js';
import { cardsByIds, catalogProduct, searchCatalog } from '../catalog/search.js';

// "People who viewed this also viewed". Each browser makes up a random id and reports the products it opens. Two products are
// related when the same visitors looked at both. The score is cosine similarity (shared visitors / sqrt(views of A * views of B)),
// so a popular product does not drown everything else. Only the last 90 days count, and nothing here names a person.
const DAYS = 90;
const VISITOR = /^[A-Za-z0-9_-]{16,64}$/;
const since = () => new Date(Date.now() - DAYS * 86400000).toISOString();

export async function recordView(db, slug, visitor) {
  if (typeof visitor !== 'string' || !VISITOR.test(visitor)) return;
  const currentCatalogProduct = await catalogProduct(db, slug);
  if (!currentCatalogProduct) return;
  await db.run(
    `INSERT INTO product_views (visitor, product_id, viewed_at) VALUES (?, ?, ?)
     ON CONFLICT (visitor, product_id) DO UPDATE SET viewed_at = excluded.viewed_at`,
    [visitor, currentCatalogProduct.id, nowIso()],
  );
  // now and then, forget what is too old to count
  if (Math.random() < 0.02)
    await db.run('DELETE FROM product_views WHERE viewed_at < ?', [since()]);
}

export async function alsoViewed(db, slug, limit) {
  const max = Math.min(Math.max(Number(limit) || 8, 1), 12);
  const currentCatalogProduct = await catalogProduct(db, slug);
  if (!currentCatalogProduct) return { items: [], viewed: false };
  const from = since();
  const pairs = await db.all(
    `SELECT b.product_id AS id, COUNT(*) AS co
       FROM product_views a JOIN product_views b ON b.visitor = a.visitor AND b.product_id <> a.product_id
      WHERE a.product_id = ? AND a.viewed_at >= ? AND b.viewed_at >= ?
      GROUP BY b.product_id ORDER BY co DESC LIMIT 60`,
    [currentCatalogProduct.id, from, from],
  );
  let ranked = [];
  if (pairs.length) {
    const ids = [currentCatalogProduct.id, ...pairs.map((pair) => pair.id)];
    const counts = await db.all(
      `SELECT product_id AS id, COUNT(*) AS n FROM product_views WHERE viewed_at >= ? AND product_id IN (${ids.map(() => '?').join(',')}) GROUP BY product_id`,
      [from, ...ids],
    );
    const lookup = new Map(counts.map((count) => [count.id, Number(count.n)]));
    const mine = lookup.get(currentCatalogProduct.id) || 1;
    ranked = pairs
      .map((pair) => ({
        id: pair.id,
        score: Number(pair.co) / Math.sqrt(mine * (lookup.get(pair.id) || 1)),
      }))
      .sort((left, right) => right.score - left.score)
      .map((item) => item.id);
  }
  // products that have been hidden or switched off drop out here; the catalog only holds what can be shown
  const viewed = (await cardsByIds(db, ranked))
    .filter((item) => item.id !== currentCatalogProduct.id)
    .slice(0, max);
  const items = [...viewed];
  if (items.length < max) {
    // too few shared views yet (a new shop): top up from the same category so the row is never empty
    const cat = await searchCatalog(db, {
      category: currentCatalogProduct.category_slug,
      limit: 24,
    }).catch(() => ({
      items: [],
    }));
    const have = new Set([currentCatalogProduct.id, ...items.map((item) => item.id)]);
    for (const item of cat.items) if (items.length < max && !have.has(item.id)) items.push(item);
  }
  return { items, viewed: viewed.length > 0 };
}
