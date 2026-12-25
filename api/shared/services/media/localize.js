// Pictures given as a web address are copied into the store's own storage (R2) when they are saved, so the shop serves
// them from Cloudflare's cache and never depends on, or pays for traffic to, somebody else's server.
//
// Safe by design: the admin types the address, so the Worker must never be tricked into fetching something private.
//   - https only, standard port, no login in the address, no raw IP addresses, no local or internal names
//   - redirects are followed by hand (at most 3) and every hop is checked again
//   - 8 seconds and 5 MB at most; the file must really be a JPG, PNG or WebP (the first bytes decide, not the header)
// A picture that cannot be copied is kept as typed (the link may work later) and reported, so saving never fails because of it.
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_HOPS = 3;
const TIMEOUT_MS = 8000;
const MAX_PER_SAVE = 12;

export const isExternal = (link) => typeof link === 'string' && /^https?:\/\//i.test(link.trim());

// returns the address as a URL when it is safe to fetch, otherwise null
export function safeAddress(link) {
  let address;
  try {
    address = new URL(String(link).trim());
  } catch {
    return null;
  }
  const host = address.hostname.toLowerCase();
  const ipLiteral = /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || host.startsWith('[');
  const internal =
    host === 'localhost' ||
    !host.includes('.') ||
    /\.(local|internal|localhost|lan|home|corp)$/.test(host);
  if (address.protocol !== 'https:' || address.username || address.password) return null;
  if (address.port && address.port !== '443') return null;
  if (ipLiteral || internal) return null;
  return address;
}

// what the first bytes say the file is
export function sniff(bytes) {
  const startsWith = (...codes) => codes.every((code, index) => bytes[index] === code);
  if (startsWith(0xff, 0xd8, 0xff)) return { type: 'image/jpeg', ext: 'jpg' };
  if (startsWith(0x89, 0x50, 0x4e, 0x47)) return { type: 'image/png', ext: 'png' };
  const riff = startsWith(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45;
  if (riff && bytes[10] === 0x42 && bytes[11] === 0x50) return { type: 'image/webp', ext: 'webp' };
  return null;
}

async function download(link, fetchFn) {
  let address = safeAddress(link);
  for (let hop = 0; address && hop <= MAX_HOPS; hop += 1) {
    const response = await fetchFn(address.href, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: 'image/jpeg,image/png,image/webp', 'user-agent': 'MoonloomImageCopy/1.0' },
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get('location');
      address = next ? safeAddress(new URL(next, address).href) : null;
    } else {
      return response.ok ? response : null;
    }
  }
  return null;
}

// Copies one picture. Returns "/api/media/<file>" or null when it could not be copied.
export async function copyToStorage(env, link, fetchFn = fetch) {
  if (!env?.MEDIA || !safeAddress(link)) return null;
  try {
    const response = await download(link, fetchFn);
    if (!response) return null;
    if (Number(response.headers.get('content-length') || 0) > MAX_BYTES) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return null;
    const kind = sniff(bytes);
    if (!kind) return null;
    const key = `${crypto.randomUUID()}.${kind.ext}`;
    await env.MEDIA.put(key, bytes, {
      httpMetadata: { contentType: kind.type, cacheControl: 'public, max-age=31536000, immutable' },
    });
    return `/api/media/${key}`;
  } catch {
    return null;
  }
}

// A list of addresses (a product's pictures): web addresses are copied, our own links and everything else stay.
// Returns the new list and how many pictures could not be copied.
export async function localizeList(env, links, { fetchFn = fetch } = {}) {
  if (!env?.MEDIA) return { links, failed: 0 }; // no storage switched on: addresses stay as typed
  const wanted = new Map();
  links
    .filter(isExternal)
    .slice(0, MAX_PER_SAVE)
    .forEach((link) => wanted.set(link, null));
  await Promise.all(
    [...wanted.keys()].map(async (link) =>
      wanted.set(link, await copyToStorage(env, link, fetchFn)),
    ),
  );
  const out = links.map((link) => wanted.get(link) || link);
  const failed = links.filter((link) => isExternal(link) && !wanted.get(link)).length;
  return { links: out, failed };
}

// Same for one address.
export async function localizeOne(env, link, options) {
  if (!isExternal(link)) return { link, failed: 0 };
  const done = await localizeList(env, [link], options);
  return { link: done.links[0], failed: done.failed };
}

// A whole saved object (the store's look): every image_url / logo_url inside it.
export async function localizeDeep(env, value, options) {
  let failed = 0;
  const walk = async (node) => {
    if (Array.isArray(node)) return Promise.all(node.map(walk));
    if (!node || typeof node !== 'object') return node;
    await Promise.all(
      Object.keys(node).map(async (key) => {
        if ((key === 'image_url' || key === 'logo_url') && isExternal(node[key])) {
          const done = await localizeOne(env, node[key], options);
          node[key] = done.link;
          failed += done.failed;
        } else {
          await walk(node[key]);
        }
      }),
    );
    return node;
  };
  await walk(value);
  return failed;
}
