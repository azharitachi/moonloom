// Register and log in; builds the login token and the public view of a user.
import { linkGuestOrders } from '../orders/track.js';
import { signJwt } from '../../lib/jwt.js';
import { STAFF_IDLE_SECONDS } from '../../lib/session.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { conflict, unauthorized } from '../../lib/http.js';
import { LIMITS as limits } from '../../lib/limits.js';
import * as validate from '../../lib/validate.js';
import * as users from '../../repos/userRepo.js';
import * as account from '../../repos/accountRepo.js';
import { permissionsOf } from '../team/access.js';

export const publicUser = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
});

export const tokenFor = (env, user) =>
  user.role === 'customer'
    ? signJwt({ sub: user.id, role: user.role, email: user.email }, env.JWT_SECRET)
    : signJwt(
        { sub: user.id, role: user.role, email: user.email, st: Math.floor(Date.now() / 1000) },
        env.JWT_SECRET,
        STAFF_IDLE_SECONDS,
      );

export async function register(db, env, body) {
  const data = {
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    passwordHash: await hashPassword(validate.password(body.password)),
  };
  if (await users.findByEmail(db, data.email)) {
    throw conflict('An account with this email already exists. Please log in.');
  }
  // An address given at sign-up is saved as the default one, in the same step as the account.
  const hasAddress = body.address || body.city;
  const addr = hasAddress
    ? {
        label: 'Home',
        name: data.name,
        phone: validate.phone(body.phone),
        address: validate.text(body.address, 'Address', { max: limits.address }),
        city: validate.text(body.city, 'City', { max: limits.city }),
      }
    : null;
  const { id, statement } = users.insertStatement(data);
  await db.batch([statement, ...(addr ? [account.addressInsertStatement(id, addr, true)] : [])]);
  const user = await users.findById(db, id);
  await linkGuestOrders(db, user); // earlier guest orders with the same email and phone appear in My orders
  return { user: publicUser(user), token: await tokenFor(env, user) };
}

export async function login(db, env, body) {
  const email = validate.email(body.email);
  const user = await users.findByEmail(db, email);
  const given = String(body.password || '');
  const ok =
    user &&
    given.length <= limits.password.max &&
    (await verifyPassword(given, user.password_hash));
  if (!ok) throw unauthorized('Incorrect email or password');
  if (user.role === 'staff') await permissionsOf(db, user); // a revoked staff member is told why, not let in
  await linkGuestOrders(db, user); // a guest order placed after sign-up, with the same email and phone, joins on the next login
  return { user: publicUser(user), token: await tokenFor(env, user) };
}
