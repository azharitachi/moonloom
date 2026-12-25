// The list of people who may sign in to the online console, kept in the admins table of the console's D1 database.
// The owner (set by cloud:console-sync) is separate and always works; these are the partners added later.
// Only password hashes are stored, never passwords. Pure functions here, so they are easy to test.
import { randomBytes, pbkdf2Sync } from 'node:crypto';

export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD = 12;

export function hashPassword(password) {
  const salt = randomBytes(16);
  const iter = 100000;
  return `pbkdf2$${iter}$${salt.toString('hex')}$${pbkdf2Sync(password, salt, iter, 32, 'sha256').toString('hex')}`;
}

// a readable password with no look-alike letters, e.g. "kqwz-4mhp-xr7d-9tna"
export function makePassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(16);
  const parts = [];
  for (let index = 0; index < 4; index++)
    parts.push(
      [...bytes.subarray(index * 4, index * 4 + 4)]
        .map((item) => chars[item % chars.length])
        .join(''),
    );
  return parts.join('-');
}

export class AdminError extends Error {}

export const clean = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((item) => item && EMAIL.test(String(item.email || '')) && item.hash)
    .map((item) => ({
      email: String(item.email).toLowerCase(),
      hash: item.hash,
      added: item.added || '',
      role: item.role === 'manager' ? 'manager' : 'admin',
    }));

// Each returns the new list (and, for add and password, the password to hand over).
export function addAdmin(list, email, password, owner = '', role = 'admin') {
  if (['partner', 'sales-partner', 'sales_partner'].includes(role)) role = 'manager'; // a sales partner is stored as role "manager"
  if (!['admin', 'manager'].includes(role))
    throw new AdminError(
      'The role is admin (full access) or sales partner (limited, needs approval).',
    );
  email = String(email || '')
    .trim()
    .toLowerCase();
  if (!EMAIL.test(email))
    throw new AdminError("Give the partner's email:  --email=name@example.com");
  if (email === owner.toLowerCase()) throw new AdminError('That is the owner login already.');
  if (list.some((item) => item.email === email))
    throw new AdminError(
      `${email} is already an admin. To change the password use:  password --email=${email}`,
    );
  const pw = password || makePassword();
  if (pw.length < MIN_PASSWORD)
    throw new AdminError(`The password needs at least ${MIN_PASSWORD} characters.`);
  return {
    list: [
      ...list,
      { email, hash: hashPassword(pw), added: new Date().toISOString().slice(0, 10), role },
    ],
    password: pw,
    generated: !password,
  };
}

export function removeAdmin(list, email) {
  email = String(email || '')
    .trim()
    .toLowerCase();
  if (!list.some((item) => item.email === email))
    throw new AdminError(`${email || 'That email'} is not in the admin list.`);
  return { list: list.filter((item) => item.email !== email) };
}

export function resetPassword(list, email, password) {
  email = String(email || '')
    .trim()
    .toLowerCase();
  const at = list.findIndex((item) => item.email === email);
  if (at < 0) throw new AdminError(`${email || 'That email'} is not in the admin list.`);
  const pw = password || makePassword();
  if (pw.length < MIN_PASSWORD)
    throw new AdminError(`The password needs at least ${MIN_PASSWORD} characters.`);
  const next = list.slice();
  next[at] = { ...next[at], hash: hashPassword(pw) };
  return { list: next, password: pw, generated: !password };
}
