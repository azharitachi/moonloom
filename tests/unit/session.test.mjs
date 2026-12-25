// Staff sign-ins end 30 minutes after their last use; shoppers keep 7 days.
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { signJwt, verifyJwt } from '../../api/shared/lib/jwt.js';
import { loadUser } from '../../api/shared/middleware/auth.js';
import { tokenFor } from '../../api/shared/services/accounts/auth.js';

let count = 0;
const ok = (name, cond) => {
  assert.ok(cond, name);
  console.log('  ok', ++count, name);
};
const env = { JWT_SECRET: 'secret-for-tests' };
const app = new Hono();
app.use('*', loadUser);
app.get('/me', (have) => have.json({ user: have.get('user') || null }));
const call = async (token) => {
  const request = await app.request('/me', { headers: { Authorization: `Bearer ${token}` } }, env);
  return { user: (await request.json()).user, fresh: request.headers.get('x-refreshed-token') };
};
const now = () => Math.floor(Date.now() / 1000);
const staff = { id: 1, role: 'admin', email: 'a@x.com' };

// a shopper: 7 days, never renewed
let currentTokenFor = await tokenFor(env, { id: 2, role: 'customer', email: 'c@x.com' });
let response = await call(currentTokenFor);
ok('a shopper token works', response.user?.role === 'customer');
ok('and is not renewed', response.fresh === null);
ok('it lasts 7 days', (await verifyJwt(currentTokenFor, env.JWT_SECRET)).exp - now() > 6.9 * 86400);

// staff: 30 minutes
currentTokenFor = await tokenFor(env, staff);
const currentVerifyJwt = await verifyJwt(currentTokenFor, env.JWT_SECRET);
ok(
  'a staff token lasts 30 minutes',
  currentVerifyJwt.exp - now() <= 1800 && currentVerifyJwt.exp - now() > 1790,
);
response = await call(currentTokenFor);
ok('it works', response.user?.email === 'a@x.com' && response.user.role === 'admin');
ok('a token that was just made is not renewed again', response.fresh === null);

// used again later: renewed for another 30 minutes
currentTokenFor = await signJwt(
  { sub: 1, role: 'admin', email: 'a@x.com', st: now() - 600 },
  env.JWT_SECRET,
  600,
);
response = await call(currentTokenFor);
ok('a token with 10 minutes left that is used gets renewed', !!response.fresh);
const renewed = await verifyJwt(response.fresh, env.JWT_SECRET);
ok(
  'the renewed token lasts 30 minutes again',
  renewed.exp - now() > 1790 && renewed.role === 'admin' && renewed.sub === 1,
);
ok(
  'and keeps the time they first signed in',
  renewed.st === now() - 600 || Math.abs(renewed.st - (now() - 600)) <= 1,
);
ok('the renewed token works', (await call(response.fresh)).user?.email === 'a@x.com');

// not used for 30 minutes: gone
currentTokenFor = await signJwt(
  { sub: 1, role: 'admin', email: 'a@x.com', st: now() - 3600 },
  env.JWT_SECRET,
  -60,
);
response = await call(currentTokenFor);
ok(
  'a staff token that was not used for 30 minutes is refused',
  response.user === null && response.fresh === null,
);

// the old kind (7 days, no sign-in time) is no longer accepted for staff
currentTokenFor = await signJwt({ sub: 1, role: 'admin', email: 'a@x.com' }, env.JWT_SECRET);
ok('an old 7-day staff token is refused', (await call(currentTokenFor)).user === null);
currentTokenFor = await signJwt({ sub: 1, role: 'cashier', email: 'k@x.com' }, env.JWT_SECRET);
ok('also for cashiers and other staff', (await call(currentTokenFor)).user === null);

// however busy they are, a staff sign-in ends after 7 days
currentTokenFor = await signJwt(
  { sub: 1, role: 'admin', email: 'a@x.com', st: now() - 8 * 86400 },
  env.JWT_SECRET,
  600,
);
response = await call(currentTokenFor);
ok('after 7 days it is no longer renewed', response.user !== null && response.fresh === null);
ok('a forged token is refused', (await call(`${currentTokenFor.slice(0, -3)}abc`)).user === null);

console.log(`\nsession: ${count} checks passed`);
