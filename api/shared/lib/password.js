// PBKDF2-SHA256 via Web Crypto (works in Workers and Node 20+).
// 100,000 iterations is the maximum Cloudflare Workers allows.
const ITERATIONS = 100_000;

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (salt) => Uint8Array.from(atob(salt), (item) => item.charCodeAt(0));

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}

function safeEqual(value, bytes) {
  if (value.length !== bytes.length) return false;
  let diff = 0;
  for (let index = 0; index < value.length; index++)
    diff |= value.charCodeAt(index) ^ bytes.charCodeAt(index);
  return diff === 0;
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword(password, stored) {
  const [, iterations, salt, hash] = stored.split('$');
  const candidate = toB64(await derive(password, fromB64(salt), Number(iterations)));
  return safeEqual(candidate, hash);
}
