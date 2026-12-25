// Admin reports. Every report reads orders (online and counter sales alike) and works out its numbers here, so the same code
// runs on D1 and Postgres. Definitions, used by every report:
//   sales    = what the orders came to (items - discounts + delivery), for orders that are not cancelled or returned
//   refunds  = money paid back in the period (counter refunds and received returns), counted on the day they were paid back
//   net      = sales - refunds
//   tax      = sales tax charged on the orders (inside the prices, or added on top)
//   profit   = items - what they cost - discounts - tax that is inside the prices; orders with an item that has no purchase price are left out and counted
export { REPORTS } from './list.js';
export { runReport, reportOptions } from './run.js';
