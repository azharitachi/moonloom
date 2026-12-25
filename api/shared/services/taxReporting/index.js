// Everything a counter sale must be reported to after it is saved (FBR, the provincial authority ...), behind one door.
// The till does not know who is listening: it calls afterSale / afterRefund, asks for the receipt blocks and, on a schedule,
// flushDue. To report to one more place, write a module with the same four functions and add it to REPORTERS.
import { log } from '../../lib/log.js';
import * as authority from '../authority/queue.js';
import * as fbr from '../fbr/queue.js';

// key = the property on the receipt the web app reads
const REPORTERS = [
  { key: 'fbr', ...pick(fbr) },
  { key: 'authority', ...pick(authority) },
];
function pick(match) {
  return {
    afterSale: match.afterSale,
    afterRefund: match.afterRefund,
    flushDue: match.flushDue,
    receiptInfo: match.receiptInfo,
  };
}

// One reporter failing never stops the others, and never fails the sale.
const each = (fn, what) =>
  Promise.allSettled(REPORTERS.map((reporter) => fn(reporter))).then((out) =>
    out.forEach(
      (item, index) =>
        item.status === 'rejected' &&
        log.error(`reporting.${what}_failed`, {
          reporter: REPORTERS[index].key,
          error: item.reason,
        }),
    ),
  );

export const afterSale = (db, env, orderId, branchId) =>
  each((result) => result.afterSale(db, env, orderId, branchId), 'afterSale');
export const afterRefund = (db, env, refundId, orderId, branchId) =>
  each((result) => result.afterRefund(db, env, refundId, orderId, branchId), 'afterRefund');
export const flushDue = (db, env, limit) =>
  each((result) => result.flushDue(db, env, limit), 'flushDue');

// { fbr: {...} | null, authority: {...} | null } for a receipt
export async function receipts(db, orderId) {
  const rows = await Promise.all(
    REPORTERS.map((reporter) => reporter.receiptInfo(db, orderId).catch(() => null)),
  );
  return Object.fromEntries(REPORTERS.map((reporter, index) => [reporter.key, rows[index]]));
}
