// The daily request cap a store can have; counts requests and refuses when the cap is reached.
import { HttpError } from '../../lib/http.js';
import { cached } from '../../lib/memo.js';

// A daily cap on shopper traffic, kept in store_request_limit (set from the Console, read-only here). 0 or no row = no cap.
// Counting every request in the database would cost a write per page view, so each worker keeps its own tally and adds it to
// request_counts every FLUSH requests. Close to the cap it adds every request, so the cap holds exactly on one worker and
// within a few requests per worker when several are running.
const FLUSH = 10;
const DAY_MS = 86400000;
const PK_OFFSET = 5 * 3600000; // Pakistan time

// What never counts, so a store that reached its cap can still be run and paid:
// staff screens, signing in, the payment gateway's calls back, and what the shop needs to draw itself.
const EXEMPT =
  /^\/api\/(admin|branch|stock|pos|pharmacist|auth|payments|app-token|settings|health)(\/|$)/;

export const dayOf = (ms = Date.now()) => new Date(ms + PK_OFFSET).toISOString().slice(0, 10);
const secondsToMidnight = (ms = Date.now()) =>
  Math.max(60, Math.ceil((DAY_MS - ((ms + PK_OFFSET) % DAY_MS)) / 1000));

const getMax = (db) =>
  cached(db, 'request-limit', async () => {
    try {
      const row = await db.first('SELECT max_per_day FROM store_request_limit WHERE id = 1');
      return Number(row?.max_per_day) || 0;
    } catch {
      return 0; // table not created yet
    }
  });

const tally = { day: '', known: 0, pending: 0 };

async function flush(db, day) {
  const add = tally.pending;
  tally.pending = 0;
  try {
    const row = await db.first(
      `INSERT INTO request_counts (day, n) VALUES (?, ?)
       ON CONFLICT (day) DO UPDATE SET n = request_counts.n + excluded.n RETURNING n`,
      [day, add],
    );
    tally.known = Number(row?.n) || tally.known;
  } catch {
    tally.pending += add; // try again next time; never turn a counting problem into a shopper's error
  }
}

const isCounted = (path, user) => !EXEMPT.test(path) && (!user || user.role === 'customer');

export async function countRequest(context) {
  const url = new URL(context.req.url);
  if (context.req.method === 'OPTIONS' || !isCounted(url.pathname, context.get('user'))) return;
  const db = context.get('db');
  const max = await getMax(db);
  if (!max) return;
  const day = dayOf();
  if (tally.day !== day) {
    Object.assign(tally, { day, known: 0, pending: 0 });
    await flush(db, day); // first request of the day on this worker: learn today's total
  }
  tally.pending++;
  if (tally.pending >= FLUSH || max - (tally.known + tally.pending) <= FLUSH) await flush(db, day);
  if (tally.known + tally.pending > max) {
    context.header('Retry-After', String(secondsToMidnight()));
    throw new HttpError(
      429,
      'This shop has reached its limit for today. Please try again tomorrow.',
      {
        code: 'daily_limit',
      },
    );
  }
}
