// The till at a branch counter: sales, payments, shifts, refunds, held carts. A counter sale is an ordinary order (so stock, reports
// and profit work as everywhere) with fulfilment method "walkin", created already paid and delivered.
// This file only lists what the other files in this folder offer, so the rest of the app can import from one place.
export { METHODS, PAPERS } from './shared.js';
export { getPosMode, requirePos, cashierOf } from './access.js';
export { getSettings, saveSettings } from './settings.js';
export {
  openShiftOf,
  requireShift,
  openShift,
  shiftSummary,
  closeShift,
  closeShiftById,
} from './shifts.js';
export { searchItems, itemByBarcode } from './items.js';
export { quote } from './cart.js';
export { listRules, setRule, searchForRules } from './discountRules.js';
export { createSale } from './sales.js';
export { receipt, listSales, saleOf } from './receipts.js';
export { refundSale } from './refunds.js';
export { listHolds, holdCart, resumeHold, dropHold } from './holds.js';
