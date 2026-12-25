// Short-lived "this came from the store app" token: "<expires>.<HMAC signature>".
// The app asks for one (POST /api/app-token) and sends it as X-App-Token on every write.
const enc = new TextEncoder();
const secretOf = (env) => env.APP_SECRET || env.JWT_SECRET || '';
const toB64 = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function sign(env, exp) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretOf(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toB64(await crypto.subtle.sign('HMAC', key, enc.encode(`app.${exp}`)));
}

export async function makeAppToken(env, ttlSeconds = 1800) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  return { token: `${exp}.${await sign(env, exp)}`, expiresIn: ttlSeconds };
}

export async function checkAppToken(env, token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !secretOf(env) || Number(exp) < Date.now() / 1000) return false;
  const expected = await sign(env, exp);
  if (expected.length !== sig.length) return false;
  let diff = 0; // constant-time compare
  for (let index = 0; index < sig.length; index++)
    diff |= expected.charCodeAt(index) ^ sig.charCodeAt(index);
  return diff === 0;
}
