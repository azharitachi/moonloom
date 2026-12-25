// Extra checks in front of order placement: per-address hourly limit and the optional CAPTCHA.
import { HttpError } from '../../../shared/lib/http.js';
import * as orders from '../../../shared/repos/orderRepo.js';
import { verifyTurnstile } from './turnstile.js';

export async function orderGate(db, env, body, ip) {
  const limit = Number(env.ORDER_LIMIT_PER_HOUR ?? 10); // 0 = no limit
  if (limit > 0 && ip) {
    const since = new Date(Date.now() - 3600_000).toISOString();
    if ((await orders.countRecentByIp(db, ip, since)) >= limit) {
      throw new HttpError(
        429,
        'Too many orders from your network. Please try again later or contact us.',
      );
    }
  }
  await verifyTurnstile(env, body?.turnstileToken, ip);
}
