// An Excel import can carry pictures as web addresses (products, categories, the store's look). When the store has R2
// they are copied into it, exactly like saving a product on screen, so the shop does not depend on other people's servers.
//
// A Worker may only make so many outside requests per call, so the import request itself copies up to 40 pictures (more
// with IMPORT_PICTURE_LIMIT; the same address in many rows counts once). The rest stay as typed and are counted in `left`.
// The Import screen then calls "POST /api/admin/migrate/images" with { "all": true } a few pictures at a time until none is
// left, so every web address ends up in R2 (scripts can make the same calls).
import { copyToStorage, isExternal } from '../../../shared/services/media/localize.js';

export const MAX_COPIES = 40; // safe on the Workers Free plan (50 outside requests per call); a paid plan allows far more
// IMPORT_PICTURE_LIMIT (a variable on the store's Worker) raises it: Workers Paid allows 10,000 subrequests per call
export const maxCopies = (env) => {
  const set = Math.floor(Number(env?.IMPORT_PICTURE_LIMIT));
  return set > 0 ? Math.min(set, 5000) : MAX_COPIES;
};
const AT_ONCE = 5;
const IMAGE_KEYS = ['image_url', 'logo_url'];

// every picture address inside the store's look (nested rows, slides, banners)
function configLinks(node, out = []) {
  if (Array.isArray(node)) node.forEach((item) => configLinks(item, out));
  else if (node && typeof node === 'object')
    Object.entries(node).forEach(([key, value]) => {
      if (IMAGE_KEYS.includes(key) && isExternal(value)) out.push(value);
      else configLinks(value, out);
    });
  return out;
}

function swapInConfig(node, copies) {
  if (Array.isArray(node)) node.forEach((item) => swapInConfig(item, copies));
  else if (node && typeof node === 'object')
    Object.keys(node).forEach((key) => {
      if (IMAGE_KEYS.includes(key) && isExternal(node[key]))
        node[key] = copies.get(node[key]) || node[key];
      else swapInConfig(node[key], copies);
    });
}

// plan: { products: [{ images }], categories: [{ image_url }], config }. Changes the plan in place.
// Returns { copied, left }: pictures now in R2, and pictures kept as typed (not copied, or over the limit).
export async function copyImportPictures(
  env,
  plan,
  { fetchFn = fetch, max = maxCopies(env) } = {},
) {
  if (!env?.MEDIA) return { copied: 0, left: 0 };
  const wanted = new Set([
    ...plan.products.flatMap((product) => (product.images || []).filter(isExternal)),
    ...plan.categories.map((category) => category.image_url).filter(isExternal),
    ...configLinks(plan.config),
  ]);
  const todo = [...wanted].slice(0, max);
  const copies = new Map();
  for (let start = 0; start < todo.length; start += AT_ONCE)
    // eslint-disable-next-line no-await-in-loop -- a few at a time on purpose, not all at once
    await Promise.all(
      todo.slice(start, start + AT_ONCE).map(async (link) => {
        const local = await copyToStorage(env, link, fetchFn);
        if (local) copies.set(link, local);
      }),
    );
  plan.products.forEach((product) => {
    product.images = (product.images || []).map((link) => copies.get(link) || link);
  });
  plan.categories.forEach((category) => {
    category.image_url = copies.get(category.image_url) || category.image_url;
  });
  swapInConfig(plan.config, copies);
  return { copied: copies.size, left: wanted.size - copies.size };
}
