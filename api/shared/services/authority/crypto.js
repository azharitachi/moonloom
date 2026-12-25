// Authority passwords and tokens are stored encrypted (AES-GCM) with a key derived from the store's APP_SECRET / JWT_SECRET,
// so a copy of the database alone does not give anyone the credentials.
const enc = new TextEncoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const unb64 = (text) => Uint8Array.from(atob(text), (item) => item.charCodeAt(0));

async function keyOf(env) {
  const text = env?.APP_SECRET || env?.JWT_SECRET || '';
  if (!text)
    throw new Error('The store has no APP_SECRET or JWT_SECRET to protect saved credentials with.');
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`moonloom-authority:${text}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(env), enc.encode(text)),
  );
  return `v1:${b64(iv)}:${b64(ct)}`;
}
export async function open(env, sealed) {
  if (!sealed) return '';
  const [value, iv, ct] = String(sealed).split(':');
  if (value !== 'v1') return '';
  try {
    const out = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unb64(iv) },
      await keyOf(env),
      unb64(ct),
    );
    return new TextDecoder().decode(out);
  } catch {
    return ''; // the secret changed since it was saved: the owner enters the credential again
  }
}
export const hint = (plain) => (plain ? `••••${plain.slice(-4)}` : '');
