// Serves uploaded files (photos) from storage.
import { Hono } from 'hono';
import { notFound } from '../../shared/lib/http.js';

const app = new Hono();

// Serves files uploaded through the app (stored in R2): product photos, and photos/videos attached to returns.
// Honours Range requests so videos can be played and skipped through on every browser.
app.get('/:key{.+}', async (context) => {
  if (!context.env.MEDIA) throw notFound();
  const key = context.req.param('key');
  if (key.startsWith('rx/')) throw notFound(); // prescriptions are private: see /api/rx/file/:id
  if (key.startsWith('proofs/')) throw notFound(); // bank transfer receipts are private: only the admin opens them
  const range = /^bytes=(\d*)-(\d*)$/.exec(context.req.header('range') || '');
  if (range && (range[1] || range[2])) {
    const head = await context.env.MEDIA.head(key);
    if (!head) throw notFound();
    const { size } = head;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end)
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const part = await context.env.MEDIA.get(key, {
      range: { offset: start, length: end - start + 1 },
    });
    return new Response(part.body, {
      status: 206,
      headers: {
        'Content-Type': head.httpMetadata?.contentType || 'application/octet-stream',
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(end - start + 1),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  }
  const object = await context.env.MEDIA.get(key);
  if (!object) throw notFound();
  return new Response(object.body, {
    headers: {
      'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
      'Content-Length': String(object.size),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
});

export default app;
