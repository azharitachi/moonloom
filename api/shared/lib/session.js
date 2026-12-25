// How long a sign-in lasts. Shoppers stay signed in for 7 days. Staff (admin, cashier, branch, warehouse) get a token that
// lasts 30 minutes and is renewed by every request they make (middleware/auth.js), so one that is not used for 30 minutes
// stops working. However busy they are, a staff sign-in ends after 7 days.
export const STAFF_IDLE_SECONDS = 30 * 60;
export const STAFF_MAX_SECONDS = 7 * 24 * 3600;
