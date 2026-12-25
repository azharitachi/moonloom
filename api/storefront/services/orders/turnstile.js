// Cloudflare Turnstile (free CAPTCHA). Only enforced when TURNSTILE_SECRET is set.
import { badRequest } from '../../../shared/lib/http.js';

export async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return;
  if (!token) throw badRequest('Please complete the security check');
  const form = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) form.set('remoteip', ip);
  const res = await fetch(
    env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
    { method: 'POST', body: form },
  );
  const data = await res.json().catch(() => ({}));
  if (!data.success) throw badRequest('Security check failed. Please try again.');
}
