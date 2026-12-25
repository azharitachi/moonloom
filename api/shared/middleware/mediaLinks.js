// Photos are stored in R2 and saved in the database as /api/media/<file>. When the store has its own image address
// (MEDIA_PUBLIC_URL, for example https://acme-img.estoreops.app, the bucket's public domain), shoppers get that address
// instead. Cloudflare's cache then serves the photo and the Worker is not run for it (and not billed as a request).
// Admin pages get the same address (so the admin lists load pictures from R2 too). The database always keeps /api/media/...:
// whatever an admin saves or imports has the public address turned back into /api/media/ before any route sees it.
// Private files (prescriptions, bank receipts) always stay behind the Worker.
const PRIVATE = '(?!rx/|proofs/)';
const mediaBase = (env) =>
  String(env?.MEDIA_PUBLIC_URL || '')
    .trim()
    .replace(/\/+$/, '');

export const withMediaBase = (text, base) =>
  base ? text.replace(new RegExp(`/api/media/${PRIVATE}`, 'g'), `${base}/`) : text;

export const withoutMediaBase = (text, base) =>
  base ? text.split(`${base}/`).join('/api/media/') : text;

export async function mediaLinks(context, next) {
  const base = mediaBase(context.env);
  const { method, path } = context.req;
  if (base && method !== 'GET' && /json/i.test(context.req.header('content-type') || '')) {
    const raw = context.req.raw;
    const text = await raw.clone().text();
    const clean = withoutMediaBase(text, base);
    // routes read the body later, so those get the cleaned one
    if (clean !== text)
      context.req.raw = new Request(raw.url, {
        method: raw.method,
        headers: raw.headers,
        body: clean,
      });
  }
  await next();
  if (!base || method !== 'GET' || path.startsWith('/api/media/')) return;
  const { res } = context;
  if (!/json/i.test(res.headers.get('content-type') || '')) return;
  const text = await res.text();
  if (!text.includes('/api/media/')) {
    context.res = new Response(text, res);
    return;
  }
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  context.res = new Response(withMediaBase(text, base), { status: res.status, headers });
}
