import { badRequest, HttpError } from '../../../shared/lib/http.js';

// Photos and videos that show what is wrong with a returned item. Files go to R2 under returns/ and are served at /api/media/…
const TYPES = {
  'image/jpeg': ['jpg', 'image', 8],
  'image/png': ['png', 'image', 8],
  'image/webp': ['webp', 'image', 8],
  'video/mp4': ['mp4', 'video', 25],
  'video/webm': ['webm', 'video', 25],
  'video/quicktime': ['mov', 'video', 25],
};

export async function saveReturnFile(env, file) {
  if (!env.MEDIA) throw new HttpError(501, 'Uploading is not switched on for this store yet.');
  if (!file || typeof file === 'string') throw badRequest('No file received');
  const type = TYPES[file.type];
  if (!type) throw badRequest('Use a JPG, PNG or WebP photo, or an MP4, WebM or MOV video');
  if (file.size > type[2] * 1024 * 1024)
    throw badRequest(`${type[1] === 'video' ? 'Videos' : 'Photos'} can be up to ${type[2]} MB`);
  const key = `returns/${crypto.randomUUID()}.${type[0]}`;
  await env.MEDIA.put(key, file.stream(), {
    httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return { url: `/api/media/${key}`, kind: type[1] };
}
