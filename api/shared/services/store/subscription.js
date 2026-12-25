// The store's plan status: active, grace, expired or in maintenance.
import { HttpError } from '../../lib/http.js';
import * as repo from '../../repos/subscriptionRepo.js';

const DAY = 86400000;

// What the rest of the app needs to know. A store with no subscription row has no limit.
export function statusOf(row, now = Date.now()) {
  if (!row) return { managed: false, active: true };
  const until = Date.parse(row.expires_at);
  const left = until - now;
  return {
    managed: true,
    active: left > 0,
    customer: row.customer || '',
    plan: row.plan || '',
    startedAt: row.started_at || null,
    expiresAt: new Date(until).toISOString(),
    daysLeft: left > 0 ? Math.ceil(left / DAY) : 0,
    support: {
      name: row.support_name || '',
      email: row.support_email || '',
      phone: row.support_phone || '',
      whatsapp: row.support_whatsapp || '',
      hours: row.support_hours || '',
    },
  };
}

export const status = async (db) => statusOf(await repo.get(db));

// Only admins ever hear the real reason. Shoppers get a polite "back soon".
export const expiredError = (sub) =>
  new HttpError(403, 'Your subscription has ended', {
    code: 'subscription_expired',
    expiresAt: sub.expiresAt,
    support: sub.support,
  });
export const maintenanceError = () =>
  new HttpError(503, 'We will be back soon', { code: 'maintenance' });
