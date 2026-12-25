// Admin: upload a photo, or a short promotional video.
import { Hono } from 'hono';
import { badRequest, HttpError } from '../../shared/lib/http.js';

const app = new Hono();
const MB = 1024 * 1024;
// type -> [extension, largest size in MB]
const TYPES = {
  'image/jpeg': ['jpg', 5],
  'image/png': ['png', 5],
  'image/webp': ['webp', 5],
  'video/mp4': ['mp4', 25],
  'video/webm': ['webm', 25],
  'video/quicktime': ['mov', 25],
};

app.post('/', async (context) => {
  if (!context.env.MEDIA)
    throw new HttpError(
      501,
      'Uploads are not configured (R2 bucket). Paste an image URL or a YouTube or Vimeo link instead.',
    );
  const form = await context.req.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw badRequest('No file received');
  const type = TYPES[file.type];
  if (!type) throw badRequest('Use a JPG, PNG or WebP photo, or an MP4, WebM or MOV video');
  const [ext, largest] = type;
  if (file.size > largest * MB)
    throw badRequest(
      `${file.type.startsWith('video') ? 'Videos' : 'Photos'} can be up to ${largest} MB. For a longer video, paste a YouTube or Vimeo link.`,
    );

  const key = `${crypto.randomUUID()}.${ext}`;
  await context.env.MEDIA.put(key, file.stream(), {
    httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return context.json({ url: `/api/media/${key}` }, 201);
});

export default app;
