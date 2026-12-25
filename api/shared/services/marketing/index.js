// Marketing: the owner asks for ads on Facebook, Instagram and TikTok; the service invoices, runs them and writes the results back.
// Everything after the request (invoice, payment, start, results) is done by the service from its Console.
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';

export const PLATFORMS = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
export const GOALS = {
  sales: 'Get more orders',
  offer: 'Promote an offer',
  new: 'Announce something new',
};
export const BUDGETS = [5000, 10000, 25000, 50000];
export const DAYS = [7, 14, 30];
export const MIN_BUDGET = 3000;
export const MAX_BUDGET = 500000;
const OPEN = ['requested', 'invoiced', 'paid', 'running'];
const MOST_OPEN = 3;

// The service's fee on top of the ad money, in percent (set with MARKETING_FEE_PERCENT on the store; 20 when not set).
export const feePercent = (env) => {
  const value = Number(env?.MARKETING_FEE_PERCENT);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 20;
};
export const feeFor = (budget, env) => Math.round((budget * feePercent(env)) / 100);

const toRequest = (row) => ({
  ...row,
  platforms: row.platforms.split(',').filter(Boolean),
  results: row.results ? JSON.parse(row.results) : null,
  total: row.budget + row.fee,
});

export async function list(db, env) {
  const rows = await db.all('SELECT * FROM marketing_requests ORDER BY created_at DESC LIMIT 100');
  return {
    requests: rows.map(toRequest),
    options: {
      platforms: PLATFORMS,
      goals: GOALS,
      budgets: BUDGETS,
      days: DAYS,
      minBudget: MIN_BUDGET,
      maxBudget: MAX_BUDGET,
      feePercent: feePercent(env),
    },
  };
}

// What can be promoted: the whole store, one product, or one promotion.
export async function targets(db) {
  const [products, promotions] = await Promise.all([
    db.all('SELECT id, name FROM products ORDER BY name LIMIT 300'),
    db.all('SELECT id, name FROM discounts WHERE is_active = 1 ORDER BY created_at DESC LIMIT 100'),
  ]);
  return { products, promotions };
}

export async function create(db, env, input) {
  const goal = String(input.goal || '');
  if (!GOALS[goal]) throw badRequest('Choose what the ads are for.');
  const platforms = [...new Set([].concat(input.platforms || []).map(String))].filter(
    (item) => PLATFORMS[item],
  );
  if (!platforms.length) throw badRequest('Choose at least one place to advertise.');
  const budget = Math.round(Number(input.budget));
  if (!(budget >= MIN_BUDGET && budget <= MAX_BUDGET))
    throw badRequest(
      `The ad budget must be between ${MIN_BUDGET.toLocaleString()} and ${MAX_BUDGET.toLocaleString()}.`,
    );
  const days = Number(input.days);
  if (!DAYS.includes(days))
    throw badRequest(`Choose how long the ads run: ${DAYS.join(', ')} days.`);
  const kind = ['store', 'product', 'promotion'].includes(input.kind) ? input.kind : 'store';
  let targetId = null;
  let targetName = 'The whole store';
  if (kind !== 'store') {
    const row = await db.first(
      kind === 'product'
        ? 'SELECT id, name FROM products WHERE id = ?'
        : 'SELECT id, name FROM discounts WHERE id = ?',
      [String(input.targetId || '')],
    );
    if (!row) throw badRequest(`Choose the ${kind} to promote.`);
    targetId = row.id;
    targetName = row.name;
  }
  const open = await db.first(
    `SELECT COUNT(*) AS n FROM marketing_requests WHERE status IN (${OPEN.map(() => '?').join(',')})`,
    OPEN,
  );
  if (Number(open?.n) >= MOST_OPEN)
    throw badRequest(`You already have ${MOST_OPEN} requests in progress. Wait for one to finish.`);
  const now = nowIso();
  const id = newId();
  await db.run(
    `INSERT INTO marketing_requests (id, created_at, updated_at, status, goal, target_kind, target_id, target_name, platforms, budget, fee, days, note)
     VALUES (?, ?, ?, 'requested', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      now,
      now,
      goal,
      kind,
      targetId,
      targetName,
      platforms.join(','),
      budget,
      feeFor(budget, env),
      days,
      String(input.note || '')
        .trim()
        .slice(0, 500),
    ],
  );
  return toRequest(await db.first('SELECT * FROM marketing_requests WHERE id = ?', [id]));
}

// The owner may take back a request until it has been invoiced.
export async function cancel(db, id) {
  const row = await db.first('SELECT status FROM marketing_requests WHERE id = ?', [id]);
  if (!row) throw notFound('That request was not found.');
  if (row.status !== 'requested')
    throw badRequest('This request has already been invoiced. Contact support to change it.');
  await db.run("UPDATE marketing_requests SET status = 'cancelled', updated_at = ? WHERE id = ?", [
    nowIso(),
    id,
  ]);
  return { ok: true };
}
