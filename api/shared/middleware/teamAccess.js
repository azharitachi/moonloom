// The admin area is open to the owner (everything) and to staff (only what the owner ticked for them).
import { forbidden, unauthorized } from '../lib/http.js';
import { deniedMessage, needed } from '../lib/permissions.js';
import { permissionsOf } from '../services/team/access.js';

export async function requireBackOffice(context, next) {
  const user = context.get('user');
  if (!user) throw unauthorized();
  if (user.role === 'admin') {
    context.set('can', () => true);
    return next();
  }
  if (user.role !== 'staff') throw forbidden('Admin access only');
  const have = new Set(await permissionsOf(context.get('db'), user)); // refused here when revoked or switched off
  context.set('permissions', [...have]);
  context.set('can', (permission) => have.has(permission));
  const path = new URL(context.req.url).pathname;
  const need = needed(context.req.method, path);
  if (need === null) throw forbidden('This is for the store owner only');
  if (need.length && !need.some((item) => have.has(item)))
    throw forbidden(deniedMessage(need.slice(0, 1)));
  return next();
}

// For routes that only know what they change once they have read the request (a product save).
export function assertCan(context, wanted) {
  const can = context.get('can');
  const missing = wanted.filter((item) => !can(item));
  if (missing.length) throw forbidden(deniedMessage(missing));
}
