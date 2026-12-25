// Sending sales and refunds to the authority. The retrying, locking and logging are the shared outbox (../outbox);
// this file only knows how to do one send: build the request, post it, read the verdict.
import { log } from '../../lib/log.js';
import { cut, createOutbox, posted, reject, retry } from '../outbox/index.js';
import { send, Unreachable } from './client.js';
import { credsFor, getStore } from './config.js';
import { noteFacts, saleFacts, SetupError } from './facts.js';
import { forCode } from './registry.js';

const TABLE = 'authority_invoices';
// the secret never goes into the saved request
const scrub = (body) =>
  JSON.stringify(body, (key, value) => (['key', 'pos_pass'].includes(key) ? '***' : value));

async function process(row, { db, env, timeoutMs }) {
  const store = await getStore(db);
  const value = store.authority && forCode(store.authority.code);
  if (!value) return reject('setup', 'The store no longer reports to a provincial authority.');
  if (value.code !== row.authority)
    return reject(
      'setup',
      `This was meant for ${row.authority.toUpperCase()}, but the store now reports to ${value.short}.`,
    );

  const facts =
    row.kind === 'sale' ? await saleFacts(db, row.order_id) : await noteFacts(db, row.ref_id);
  if (!facts.lines.length) throw new SetupError('There is nothing on this sale to report.');
  if (row.kind === 'note') {
    // a credit note can only follow its sale
    const sale = await db.first(
      "SELECT status FROM authority_invoices WHERE kind = 'sale' AND ref_id = ?",
      [row.order_id],
    );
    if (sale?.status !== 'posted')
      return retry(
        sale?.status === 'rejected'
          ? 'Waiting: the original sale was not accepted yet. Fix that one first.'
          : 'Waiting for the original sale to reach the authority.',
        {},
        { rewind: true },
      );
  }
  const creds = await credsFor(db, env, facts.branchId, row.env);
  const built = value.build(facts, { creds, tax: store.tax, pct_code: store.pct_code });
  const common = {
    usin: facts.usin,
    ref_usin: facts.refUsin || null,
    total: facts.total,
    tax: facts.tax,
    request: cut(scrub(built.body)),
  };

  let res;
  try {
    res = await send(
      { db, env, mode: row.env, creds, mockDown: store.mock_down },
      value.code,
      built,
      timeoutMs,
    );
  } catch (error) {
    if (error instanceof Unreachable)
      return retry(
        `${value.short} could not be reached (${error.message}). It will be tried again.`,
        common,
      );
    throw error;
  }
  const verdict = value.verdict(res, facts, creds);
  const saved = { ...common, response: cut(res.json) };
  if (verdict.ok)
    return posted({ ...saved, invoice_number: verdict.number, qr_url: verdict.qr || null });
  if (verdict.retry) return retry(verdict.message, saved);
  return reject(verdict.code, verdict.message, saved);
}

export const outbox = createOutbox({ table: TABLE, name: 'authority', process });
export const { attempt, flushDue, retry: retryOne, retryAll, counts, dismiss } = outbox;

// Right after a counter sale / refund. Never throws: the sale is already safe in the database.
export async function afterSale(db, env, orderId, branchId) {
  try {
    const store = await getStore(db);
    if (!store.enabled) return;
    const row = await outbox.enqueue(db, {
      kind: 'sale',
      refId: orderId,
      orderId,
      branchId,
      env: store.mode,
      extra: { authority: store.authority.code },
    });
    await outbox.attempt(db, env, row.id, { timeoutMs: timeoutOf(env) });
  } catch (error) {
    logFail('afterSale', error, { order: orderId }); // kept for the retry queue / the admin screen
  }
}
export async function afterRefund(db, env, refundId, orderId, branchId) {
  try {
    const store = await getStore(db);
    if (!store.enabled) return;
    const sale = await db.first(
      "SELECT env FROM authority_invoices WHERE kind = 'sale' AND ref_id = ?",
      [orderId],
    );
    if (!sale) return; // sold before reporting was switched on: nothing to credit
    const row = await outbox.enqueue(db, {
      kind: 'note',
      refId: refundId,
      orderId,
      branchId,
      env: sale.env || store.mode,
      extra: { authority: store.authority.code },
    });
    await outbox.attempt(db, env, row.id, { timeoutMs: timeoutOf(env) });
  } catch (error) {
    logFail('afterRefund', error, { order: orderId, refund: refundId });
  }
}
const logFail = (where, error, item) => log.error(`authority.${where}_failed`, { ...item, error });
// how long one send may take; a till sale waits for it, so keep it short (AUTHORITY_TIMEOUT_MS overrides, 1 to 20 seconds)
const timeoutOf = (env) =>
  Math.min(Math.max(Number(env?.AUTHORITY_TIMEOUT_MS) || 8000, 1000), 20000);

const LIST_STATUS = new Set(['all', 'posted', 'pending', 'rejected', 'dismissed']);
export async function list(db, { status, q: query, page = 1, limit = 30 } = {}) {
  const where = [];
  const params = [];
  if (status && status !== 'all') {
    if (!LIST_STATUS.has(status)) return { items: [], total: 0, page: 1, limit: 30 };
    if (status === 'pending') where.push("i.status IN ('pending', 'sending')");
    else {
      where.push('i.status = ?');
      params.push(status);
    }
  }
  if (query) {
    const like = `%${String(query)
      .slice(0, 60)
      .replace(/[%_\\]/g, (match) => `\\${match}`)}%`;
    where.push("(o.order_number LIKE ? ESCAPE '\\' OR i.invoice_number LIKE ? ESCAPE '\\')");
    params.push(like, like);
  }
  const item = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const max = Math.max(1, Math.floor(Number(page)) || 1);
  const min = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 30));
  const [rows, total] = await Promise.all([
    db.all(
      `SELECT i.id, i.kind, i.order_id, i.status, i.attempts, i.next_try_at, i.invoice_number, i.qr_url, i.usin, i.ref_usin, i.posted_at, i.total, i.tax, i.env, i.authority, i.error_code, i.error, i.created_at,
              o.order_number, b.name AS branch_name
       FROM authority_invoices i JOIN orders o ON o.id = i.order_id LEFT JOIN branches b ON b.id = i.branch_id ${item}
       ORDER BY i.created_at DESC LIMIT ? OFFSET ?`,
      [...params, min, (max - 1) * min],
    ),
    db.first(
      `SELECT COUNT(*) AS n FROM authority_invoices i JOIN orders o ON o.id = i.order_id ${item}`,
      params,
    ),
  ]);
  return {
    items: rows.map((row) => ({
      ...row,
      total: Number(row.total),
      tax: Number(row.tax),
      attempts: Number(row.attempts),
    })),
    total: Number(total?.n) || 0,
    page: max,
    limit: min,
  };
}
export async function detail(db, id) {
  const row = await db.first('SELECT * FROM authority_invoices WHERE id = ?', [id]);
  if (!row) return null;
  const callback = (text) => {
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  return { ...row, request: callback(row.request), response: callback(row.response) };
}

// What the receipt prints.
export async function receiptInfo(db, orderId) {
  const rows = await db
    .all(
      'SELECT kind, ref_id, status, invoice_number, qr_url, authority, env, error, usin FROM authority_invoices WHERE order_id = ? ORDER BY created_at',
      [orderId],
    )
    .catch(() => []);
  const sale = rows.find((row) => row.kind === 'sale');
  if (!sale) return null;
  const store = await getStore(db);
  const currentForCode = forCode(sale.authority);
  return {
    authority: currentForCode?.short || sale.authority.toUpperCase(),
    status:
      sale.status === 'sending'
        ? 'pending'
        : sale.status === 'dismissed'
          ? 'rejected'
          : sale.status,
    invoice_number: sale.invoice_number || null,
    qr_url: sale.qr_url || null,
    usin: sale.usin || null,
    mock: sale.env === 'mock',
    note: sale.status === 'rejected' ? sale.error : null,
    credit_notes: rows
      .filter((row) => row.kind === 'note')
      .map((row) => ({
        refund_id: row.ref_id,
        status: row.status === 'sending' ? 'pending' : row.status,
        invoice_number: row.invoice_number || null,
      })),
    enabled: store.enabled,
  };
}
