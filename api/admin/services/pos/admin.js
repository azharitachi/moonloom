// The owner's side of the till: cashier logins, and what the tills have taken.
import { badRequest, conflict, notFound, HttpError } from '../../../shared/lib/http.js';
import { hashPassword } from '../../../shared/lib/password.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import * as validate from '../../../shared/lib/validate.js';
import * as users from '../../../shared/repos/userRepo.js';
import { findBranch } from '../../../shared/services/fulfilment/index.js';
import { getPosMode, METHODS, shiftSummary } from '../../../shared/services/pos/index.js';

const SELECT = `SELECT u.id, u.name, u.email, u.phone, u.created_at, c.branch_id, b.name AS branch_name, c.max_discount_pct, c.can_refund
  FROM pos_cashiers c JOIN users u ON u.id = c.user_id JOIN branches b ON b.id = c.branch_id`;
const shape = (result) => ({
  ...result,
  max_discount_pct: Number(result.max_discount_pct),
  can_refund: !!Number(result.can_refund),
});

export async function listCashiers(db, branchId) {
  const rows = branchId
    ? await db.all(`${SELECT} WHERE c.branch_id = ? ORDER BY u.created_at`, [branchId])
    : await db.all(`${SELECT} ORDER BY b.name, u.created_at`);
  return rows.map(shape);
}
const perms = (body = {}, cur = {}) => ({
  max:
    body.maxDiscountPct === undefined
      ? (cur.max_discount_pct ?? 0)
      : validate.int(body.maxDiscountPct, 'Discount limit', { min: 0, max: 100 }),
  refund: body.canRefund === undefined ? (cur.can_refund ? 1 : 0) : body.canRefund ? 1 : 0,
});

export async function createCashier(db, body = {}) {
  const mode = await getPosMode(db);
  const branch = await findBranch(db, body.branchId);
  if (!branch) throw notFound('Branch not found');
  const currentPerms = perms(body);
  const data = {
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    passwordHash: await hashPassword(validate.password(body.password)),
    role: 'cashier',
  };
  if (await users.findByEmail(db, data.email))
    throw conflict('An account with this email already exists. Use another email.');
  const count = async () =>
    Number((await db.first('SELECT COUNT(*) AS n FROM pos_cashiers'))?.n || 0);
  const limitErr = () =>
    new HttpError(
      403,
      `Your plan allows ${mode.max} cashier${mode.max === 1 ? '' : 's'}. Contact support to raise the limit.`,
      { code: 'limit_reached', kind: 'cashiers', limit: mode.max },
    );
  if (mode.max > 0 && (await count()) >= mode.max) throw limitErr();
  const { id, statement } = users.insertStatement(data);
  await db.batch([
    statement,
    [
      'INSERT INTO pos_cashiers (user_id, branch_id, max_discount_pct, can_refund) VALUES (?, ?, ?, ?)',
      [id, branch.id, currentPerms.max, currentPerms.refund],
    ],
  ]);
  if (mode.max > 0 && (await count()) > mode.max) {
    await db.run('DELETE FROM users WHERE id = ?', [id]);
    throw limitErr();
  } // two at once
  return (await listCashiers(db)).find((item) => item.id === id);
}
async function row(db, id) {
  const record = await db.first('SELECT user_id FROM pos_cashiers WHERE user_id = ?', [id]);
  if (!record) throw notFound('Cashier not found');
}
export async function updateCashier(db, id, body = {}) {
  await row(db, id);
  const cur = (await listCashiers(db)).find((item) => item.id === id);
  const currentPerms = perms(body, cur);
  let branchId = cur.branch_id;
  if (body.branchId && body.branchId !== cur.branch_id) {
    if (!(await findBranch(db, body.branchId))) throw notFound('Branch not found');
    if (
      await db.first('SELECT id FROM pos_shifts WHERE cashier_id = ? AND closed_at IS NULL', [id])
    )
      throw conflict("Close this cashier's shift before moving them to another branch.");
    branchId = body.branchId;
  }
  if (body.name !== undefined) {
    await db.run('UPDATE users SET name = ? WHERE id = ?', [
      validate.text(body.name, 'Name', { max: limits.personName }),
      id,
    ]);
  }
  if (body.phone !== undefined) {
    await db.run('UPDATE users SET phone = ? WHERE id = ?', [
      body.phone ? validate.phone(body.phone) : null,
      id,
    ]);
  }
  await db.run(
    'UPDATE pos_cashiers SET branch_id = ?, max_discount_pct = ?, can_refund = ? WHERE user_id = ?',
    [branchId, currentPerms.max, currentPerms.refund, id],
  );
  return (await listCashiers(db)).find((item) => item.id === id);
}
export async function removeCashier(db, id) {
  await row(db, id);
  await db.run('DELETE FROM users WHERE id = ?', [id]);
}
export async function resetCashierPassword(db, id, password) {
  await row(db, id);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
    await hashPassword(validate.password(password)),
    id,
  ]);
}

// ---- reports -------------------------------------------------------------------------------------------------------------------------------
const day = (iso, offsetMin) =>
  new Date(Date.parse(iso) + offsetMin * 60000).toISOString().slice(0, 10);
const startOf = (data, offsetMin) =>
  new Date(Date.parse(`${data}T00:00:00Z`) - offsetMin * 60000).toISOString();
const sum = (line, callback) =>
  line.reduce((total, item) => total + Number(callback(item) || 0), 0);

// from / to are dates (YYYY-MM-DD) in the shop's own time; tz = minutes ahead of UTC (Pakistan: 300).
export async function report(db, { from, to, branchId, tz = 300, shiftPage = 1 } = {}) {
  const ok = (data) =>
    /^\d{4}-\d{2}-\d{2}$/.test(data || '') && !Number.isNaN(Date.parse(`${data}T00:00:00Z`));
  const today = day(new Date().toISOString(), tz);
  const currentFrom = ok(from) ? from : today;
  const text = ok(to) ? to : currentFrom;
  if (currentFrom > text) throw badRequest('The start date is after the end date');
  if ((Date.parse(text) - Date.parse(currentFrom)) / 86400000 > 365)
    throw badRequest('Choose at most one year at a time');
  const offset = Math.max(-840, Math.min(840, Number(tz) || 0));
  const start = startOf(currentFrom, offset);
  const currentStart = startOf(
    new Date(Date.parse(`${text}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
    offset,
  );
  const bw = branchId ? ' AND s.branch_id = ?' : '';
  const bp = branchId ? [branchId] : [];
  const sales = await db.all(
    `SELECT s.order_id, s.branch_id, s.cashier_id, s.cashier_name, s.manual_discount, s.created_at, o.total, o.subtotal, o.discount, o.status, f.branch_name
    FROM pos_sales s JOIN orders o ON o.id = s.order_id JOIN order_fulfilment f ON f.order_id = s.order_id WHERE s.created_at >= ? AND s.created_at < ?${bw} ORDER BY s.created_at`,
    [start, currentStart, ...bp],
  );
  const pays = await db.all(
    `SELECT p.method, p.amount, s.created_at FROM pos_payments p JOIN pos_sales s ON s.order_id = p.order_id WHERE s.created_at >= ? AND s.created_at < ?${bw}`,
    [start, currentStart, ...bp],
  );
  const rbw = branchId ? ' AND branch_id = ?' : '';
  const refunds = await db.all(
    `SELECT amount, method, cashier_id, cashier_name, branch_id, created_at FROM pos_refunds WHERE created_at >= ? AND created_at < ?${rbw}`,
    [start, currentStart, ...bp],
  );
  const gross = sum(sales, (sale) => sale.total);
  const refunded = sum(refunds, (refund) => refund.amount);
  const days = new Map();
  const bucket = (iso) => {
    const currentDay = day(iso, offset);
    if (!days.has(currentDay))
      days.set(currentDay, { day: currentDay, sales_count: 0, gross: 0, refunds: 0, net: 0 });
    return days.get(currentDay);
  };
  for (const sale of sales) {
    const currentBucket = bucket(sale.created_at);
    currentBucket.sales_count += 1;
    currentBucket.gross += Number(sale.total);
  }
  for (const refund of refunds) bucket(refund.created_at).refunds += Number(refund.amount);
  const cashiers = new Map();
  const who = (id, name) => {
    if (!cashiers.has(id))
      cashiers.set(id, {
        cashier_id: id,
        cashier_name: name,
        sales_count: 0,
        gross: 0,
        refunds: 0,
        discounts: 0,
      });
    return cashiers.get(id);
  };
  for (const sale of sales) {
    const currentWho = who(sale.cashier_id, sale.cashier_name);
    currentWho.sales_count += 1;
    currentWho.gross += Number(sale.total);
    currentWho.discounts += Number(sale.discount);
  }
  for (const refund of refunds)
    who(refund.cashier_id, refund.cashier_name).refunds += Number(refund.amount);
  const branches = new Map();
  for (const sale of sales) {
    const item = branches.get(sale.branch_id) || {
      branch_id: sale.branch_id,
      branch_name: sale.branch_name,
      sales_count: 0,
      gross: 0,
    };
    item.sales_count += 1;
    item.gross += Number(sale.total);
    branches.set(sale.branch_id, item);
  }
  // Shifts are listed a page (20) at a time; only that page is summarised.
  const SHIFTS_PER_PAGE = 20;
  const sw = `opened_at >= ? AND opened_at < ?${branchId ? ' AND branch_id = ?' : ''}`;
  const shiftsTotal = Number(
    (
      await db.first(`SELECT COUNT(*) AS n FROM pos_shifts WHERE ${sw}`, [
        start,
        currentStart,
        ...bp,
      ])
    )?.n || 0,
  );
  const sp = Math.min(
    Math.max(1, Math.floor(Number(shiftPage)) || 1),
    Math.max(1, Math.ceil(shiftsTotal / SHIFTS_PER_PAGE)),
  );
  const shiftRows = await db.all(
    `SELECT * FROM pos_shifts WHERE ${sw} ORDER BY opened_at DESC LIMIT ? OFFSET ?`,
    [start, currentStart, ...bp, SHIFTS_PER_PAGE, (sp - 1) * SHIFTS_PER_PAGE],
  );
  const shifts = [];
  for (const sh of shiftRows) shifts.push(await shiftSummary(db, sh));
  const open = await db.all(
    `SELECT * FROM pos_shifts WHERE closed_at IS NULL${branchId ? ' AND branch_id = ?' : ''}`,
    bp,
  );
  const by = (list, match) =>
    sum(
      list.filter((item) => item.method === match),
      (item) => item.amount,
    );
  return {
    from: currentFrom,
    to: text,
    tz: offset,
    totals: {
      sales_count: sales.length,
      gross,
      discounts: sum(sales, (sale) => sale.discount),
      refunds_count: refunds.length,
      refunds: refunded,
      net: gross - refunded,
      average_sale: sales.length ? Math.round(gross / sales.length) : 0,
      by_method: Object.fromEntries(METHODS.map((method) => [method, by(pays, method)])),
      refunds_by_method: Object.fromEntries(METHODS.map((method) => [method, by(refunds, method)])),
    },
    days: [...days.values()]
      .map((item) => ({ ...item, net: item.gross - item.refunds }))
      .sort((left, right) => (left.day < right.day ? 1 : -1)),
    cashiers: [...cashiers.values()]
      .map((item) => ({ ...item, net: item.gross - item.refunds }))
      .sort((left, right) => right.net - left.net),
    branches: [...branches.values()].sort((left, right) => right.gross - left.gross),
    shifts,
    shifts_total: shiftsTotal,
    shifts_page: sp,
    shifts_per_page: SHIFTS_PER_PAGE,
    open_shifts: open.length,
  };
}
