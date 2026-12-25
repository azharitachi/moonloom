// Reads the login token and offers the "must be logged in" guard (the admin guard is in teamAccess.js).
import { signJwt, verifyJwt } from '../lib/jwt.js';
import { STAFF_IDLE_SECONDS, STAFF_MAX_SECONDS } from '../lib/session.js';
import { unauthorized } from '../lib/http.js';

// Reads "Authorization: Bearer <jwt>" and, if valid, sets c.get('user').
export async function loadUser(context, next) {
  const header = context.req.header('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token && context.env.JWT_SECRET) {
    const payload = await verifyJwt(token, context.env.JWT_SECRET);
    // staff tokens always carry the time they signed in ("st"); an older kind (7 days, no "st") is no longer accepted
    const staff = payload && payload.role !== 'customer';
    if (payload && (!staff || payload.st)) {
      context.set('user', {
        id: payload.sub,
        role: payload.role,
        email: payload.email,
        imp: payload.imp || null, // who is really behind this sign-in, when it is a "sign in as"
      });
      // A staff token is renewed (at most once every 5 minutes) while it is being used, so it ends 30 minutes after the last use.
      const now = Math.floor(Date.now() / 1000);
      if (
        staff &&
        payload.exp - now < STAFF_IDLE_SECONDS - 300 &&
        now - payload.st < STAFF_MAX_SECONDS
      ) {
        const fresh = await signJwt(
          {
            sub: payload.sub,
            role: payload.role,
            email: payload.email,
            st: payload.st,
            ...(payload.imp ? { imp: payload.imp } : {}),
          },
          context.env.JWT_SECRET,
          STAFF_IDLE_SECONDS,
        );
        context.header('X-Refreshed-Token', fresh);
      }
    }
  }
  await next();
}

export async function requireAuth(item, next) {
  if (!item.get('user')) throw unauthorized();
  await next();
}
