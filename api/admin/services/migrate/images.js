// Copies product and category pictures that still live on another shop's servers into our own storage (R2), so they keep
// working after the old shop is closed. A few per call; the screen keeps calling until nothing is left.
import { HttpError } from '../../../shared/lib/http.js';
import { copyToStorage, safeAddress } from '../../../shared/services/media/localize.js';

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const AT_ONCE = 5;
const MAX_BYTES = 5 * 1024 * 1024;
// where pictures may be downloaded from: sources name their picture hosts here, never anything the admin typed
const HOSTS = [/(^|\.)cdn\.shopify\.com$/i, /(^|\.)shopifycdn\.com$/i];
const allowed = (user, env, all = false) => {
  if (all) return !!safeAddress(user); // any public https picture
  try {
    const url = new URL(user);
    if (env.MIGRATE_IMAGE_HOSTS && env.MIGRATE_IMAGE_HOSTS.split(',').includes(url.host))
      return true;
    return url.protocol === 'https:' && HOSTS.some((host) => host.test(url.hostname));
  } catch {
    return false;
  }
};
// Only pictures on the old shop's own picture servers are touched. A picture hosted anywhere else (a link the owner pasted
// into a product) is left exactly as it is.
const SQL_HOST = `LIKE '%cdn.shopify.com%'`;
const external = (link, env, all = false) =>
  /^https?:\/\//i.test(String(link)) && allowed(link, env, all);
async function copy(env, url, fetchFn, all = false) {
  if (all) return copyToStorage(env, url, fetchFn); // any public https picture: the same safe download as on save
  if (!allowed(url, env)) return null;
  const res = await fetchFn(url).catch(() => null);
  if (!res?.ok) return null;
  const type = (res.headers.get('content-type') || '').split(';')[0].trim();
  const ext = TYPES[type];
  if (!ext) return null;
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES || !buf.byteLength) return null;
  const key = `${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, buf, {
    httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return `/api/media/${key}`;
}

const where = (col, env, all = false) => {
  if (all) return { sql: `(${col} LIKE '%http%')`, args: [] };
  const extra = (env.MIGRATE_IMAGE_HOSTS || '').split(',').filter(Boolean);
  return {
    sql: `(${[`${col} ${SQL_HOST}`, ...extra.map(() => `${col} LIKE ?`)].join(' OR ')})`,
    args: extra.map((item) => `%${item}%`),
  };
};

export async function pending(db, env = {}, all = false) {
  const pw = where('images', env, all);
  const cw = where('image_url', env, all);
  const [item, entry] = await Promise.all([
    db.first(`SELECT COUNT(*) AS n FROM products WHERE ${pw.sql}`, pw.args),
    db.first(`SELECT COUNT(*) AS n FROM categories WHERE ${cw.sql}`, cw.args),
  ]);
  return Number(item?.n || 0) + Number(entry?.n || 0);
}

// A few per call. `skip` steps over pictures that could not be copied, so one broken link cannot hold the rest up.
export async function mirror(db, env, { limit = 6, skip = {}, fetchFn = fetch, all = false } = {}) {
  const sc = Math.max(0, Number(skip.c) || 0);
  const sp = Math.max(0, Number(skip.p) || 0);
  if (!env.MEDIA)
    throw new HttpError(
      501,
      'Image storage (R2) is not switched on, so pictures cannot be copied.',
    );
  let copied = 0;
  let failed = 0;
  const errors = []; // which pictures could not be copied (the first 50), for the Import screen
  let stuckC = 0;
  let stuckP = 0;
  const cw = where('image_url', env, all);
  const pw = where('images', env, all);
  const cats = await db.all(
    `SELECT id, image_url FROM categories WHERE ${cw.sql} ORDER BY id LIMIT ? OFFSET ?`,
    [...cw.args, limit, sc],
  );
  const rows = await db.all(
    `SELECT id, images FROM products WHERE ${pw.sql} ORDER BY id LIMIT ? OFFSET ?`,
    [...pw.args, limit, sp],
  );
  const listOf = (row) => {
    try {
      return JSON.parse(row.images);
    } catch {
      return [];
    }
  };
  // each distinct address in this batch is downloaded once, five at a time, and every row of the batch that uses it gets
  // the copy (no LIKE on the address: D1 refuses long patterns)
  const done = new Map();
  const links = [
    ...cats.map((cat) => cat.image_url),
    ...rows.flatMap((row) => listOf(row).filter((item) => external(item, env, all))),
  ];
  const todo = [...new Set(links)];
  for (let start = 0; start < todo.length; start += AT_ONCE)
    // eslint-disable-next-line no-await-in-loop -- a few at a time on purpose
    await Promise.all(
      todo.slice(start, start + AT_ONCE).map(async (link) => {
        done.set(link, await copy(env, link, fetchFn, all));
      }),
    );
  const note = (place, link) => {
    failed++;
    if (errors.length < 50) errors.push({ place, url: link });
  };
  for (const cat of cats) {
    const local = done.get(cat.image_url);
    if (local) {
      copied++;
      await db.run('UPDATE categories SET image_url = ? WHERE id = ?', [local, cat.id]);
    } else {
      stuckC++;
      note(`Category ${cat.id}`, cat.image_url);
    }
  }
  for (const row of rows) {
    let left = false;
    const out = listOf(row).map((item) => {
      if (!external(item, env, all)) return item;
      if (done.get(item)) {
        copied++;
        return done.get(item);
      }
      left = true; // kept as it was: the link may work later
      note(`Product ${row.id}`, item);
      return item;
    });
    await db.run('UPDATE products SET images = ? WHERE id = ?', [JSON.stringify(out), row.id]);
    if (left) stuckP++;
  }
  const nextSkip = { c: sc + stuckC, p: sp + stuckP };
  return {
    copied,
    failed,
    errors,
    skip: nextSkip,
    remaining: Math.max(0, (await pending(db, env, all)) - nextSkip.c - nextSkip.p),
  };
}
