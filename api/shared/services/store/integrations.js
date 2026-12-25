// Which integrations the service owner switched on for this store (table store_integrations, written only by the Console).
// Couriers: on = booking through PostEx / TCS / Leopards; off = manual (pick a courier, type the tracking id, move the status by hand).
// Payments: on = the admin may connect JazzCash and shoppers may pay online.
import { badRequest } from '../../lib/http.js';
import { cached } from '../../lib/memo.js';
import { COURIER_IDS } from '../courier/rules.js';

export const getIntegrations = (db) =>
  cached(db, 'integrations', async () => {
    let result = null;
    try {
      result = await db.first('SELECT * FROM store_integrations WHERE id = 1');
    } catch {
      /* table not created yet */
    }
    const allowed = String(result?.couriers_allowed || '')
      .split(',')
      .map((part) => part.trim())
      .filter((item) => COURIER_IDS.includes(item));
    return {
      couriers: !!Number(result?.couriers_enabled),
      allowed: allowed.length ? allowed : COURIER_IDS, // nothing listed = every courier we can book with
      payments: !!Number(result?.payments_enabled),
    };
  });

export async function requireCouriers(db) {
  if (!(await getIntegrations(db)).couriers)
    throw badRequest(
      'Courier booking is not switched on for this store. Choose the courier yourself and type the tracking id.',
    );
}
export async function requirePayments(db) {
  if (!(await getIntegrations(db)).payments)
    throw badRequest('Online payments are not switched on for this store.');
}
