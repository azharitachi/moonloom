// Forgot-password flow: ask for a link, check it, set a new password.
import { newId, nowIso } from '../../lib/ids.js';
import { hashPassword } from '../../lib/password.js';
import { badRequest } from '../../lib/http.js';
import * as validate from '../../lib/validate.js';
import * as users from '../../repos/userRepo.js';

const LIFETIME_MS = 60 * 60 * 1000; // a link works for one hour
const MAX_PER_HOUR = 3; // requests per account, so nobody can use the form to flood an inbox

const sha256 = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((item) => item.toString(16).padStart(2, '0'))
    .join('');

const secret = () =>
  [...crypto.getRandomValues(new Uint8Array(32))]
    .map((item) => item.toString(16).padStart(2, '0'))
    .join('');

// Staff reset on the admin sign-in, shoppers on the store. The link opens the page for the account's own role.
export const resetPath = (role) =>
  role === 'customer' ? '/reset-password' : '/admin/reset-password';

// A new one-time link for an account. `lifetimeMs` is longer for a staff invitation than for a forgotten password.
export async function issue(db, userId, lifetimeMs = LIFETIME_MS) {
  const token = secret();
  await db.run(
    'INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    [
      newId(),
      userId,
      await sha256(token),
      new Date(Date.now() + lifetimeMs).toISOString(),
      nowIso(),
    ],
  );
  return token;
}

// Starts a reset. Returns { user, token } when there is an account to email, otherwise null.
// The caller answers the same way either way, so the form never reveals which emails have an account.
export async function request(db, rawEmail) {
  let email;
  try {
    email = validate.email(rawEmail);
  } catch {
    throw badRequest('Enter the email address of your account');
  }
  const user = await users.findByEmail(db, email);
  if (!user) return null;
  const since = new Date(Date.now() - LIFETIME_MS).toISOString();
  const recent = await db.first(
    'SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > ?',
    [user.id, since],
  );
  if (Number(recent?.n || 0) >= MAX_PER_HOUR) return null;
  const token = await issue(db, user.id);
  return { user, token };
}

const find = async (db, token) =>
  typeof token === 'string' && token.length >= 32 && token.length <= 128
    ? db.first('SELECT * FROM password_resets WHERE token_hash = ?', [await sha256(token)])
    : null;

const invalid = () => badRequest('This reset link is not valid or has expired. Ask for a new one.');

// Is the link still good? (The page asks before showing the form.)
export async function check(db, token) {
  const row = await find(db, token);
  if (!row || row.used_at || row.expires_at < nowIso()) throw invalid();
  return { ok: true };
}

// Sets the new password, and retires this link and every other open one for the account.
export async function complete(db, token, password) {
  const row = await find(db, token);
  if (!row || row.used_at || row.expires_at < nowIso()) throw invalid();
  const hash = await hashPassword(validate.password(password));
  await db.batch([
    ['UPDATE users SET password_hash = ? WHERE id = ?', [hash, row.user_id]],
    [
      'UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
      [nowIso(), row.user_id],
    ],
    // a staff invitation is accepted by choosing a password (no row for shoppers: nothing changes)
    [
      'UPDATE team_members SET accepted_at = ? WHERE user_id = ? AND accepted_at IS NULL',
      [nowIso(), row.user_id],
    ],
  ]);
  return users.findById(db, row.user_id);
}
