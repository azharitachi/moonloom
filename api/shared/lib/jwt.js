// Sign and verify login tokens (HS256 JWT).
const enc = new TextEncoder();

const toB64u = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64u = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (item) => item.charCodeAt(0));

const hmacKey = (secret, usages) =>
  crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );

export async function signJwt(payload, secret, ttlSeconds = 60 * 60 * 24 * 7) {
  const header = toB64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = toB64u(enc.encode(JSON.stringify({ ...payload, exp })));
  const sig = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret, ['sign']),
    enc.encode(`${header}.${body}`),
  );
  return `${header}.${body}.${toB64u(sig)}`;
}

export async function verifyJwt(token, secret) {
  try {
    const [header, body, sig] = token.split('.');
    const ok = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret, ['verify']),
      fromB64u(sig),
      enc.encode(`${header}.${body}`),
    );
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch {
    return null;
  }
}
