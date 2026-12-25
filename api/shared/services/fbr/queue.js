// Sending invoices to FBR. The retrying, locking and logging are the shared outbox (../outbox); this file only knows how to do one
// send: build the invoice, post it, read FBR's verdict. The table fbr_invoices holds the rows.
import { createOutbox, cut, posted, reject, retry } from '../outbox/index.js';
import { log } from '../../lib/log.js';
import { buildNote, buildSale } from './payload.js';
import { call, Unreachable, verdict } from './client.js';
import { getStore, profileOfBranch, tokenFor } from './config.js';

async function process(row, { db, env, timeoutMs }) {
  const store = await getStore(db);
  const built =
    row.kind === 'sale'
      ? await buildSale(db, row.order_id, row.env)
      : await buildNote(db, row.ref_id, row.env);
  if (row.kind === 'note' && built.refStatus !== 'posted')
    return retry(
      built.refStatus === 'rejected'
        ? 'Waiting: the original sale was not accepted by FBR yet. Fix that one first.'
        : 'Waiting for the original sale to reach FBR.',
      {},
      { rewind: true },
    );
  const currentTokenFor = tokenFor(env, row.env, built.profile, built.isDefault);
  if (!currentTokenFor.isSet)
    return reject(
      'token',
      `The ${row.env} token is not set. Add ${currentTokenFor.name} under Settings in the Console, then press Retry.`,
    );
  const common = {
    request: cut(built.request),
    total: Math.round(built.total),
    tax: built.tax,
    meta: cut(built.meta),
    profile_id: built.profile.id,
    ref_invoice_number: built.refInvoiceNumber || null,
  };
  let res;
  try {
    res = await call(
      { db, env, mode: row.env, token: currentTokenFor.token, mockDown: store.mock_down },
      'post',
      { body: built.request, timeoutMs },
    );
  } catch (error) {
    if (error instanceof Unreachable)
      return retry(`FBR could not be reached (${error.message}). It will be tried again.`, common);
    throw error;
  }
  const currentVerdict = verdict(res);
  const saved = { ...common, response: cut(res.json) };
  if (currentVerdict.ok) return posted({ ...saved, invoice_number: currentVerdict.number });
  if (currentVerdict.retry) return retry(currentVerdict.message, saved);
  return reject(currentVerdict.code, currentVerdict.message, saved);
}

export const outbox = createOutbox({ table: 'fbr_invoices', name: 'fbr', process });
export const { attempt, flushDue, retry: retryOne, retryAll, counts } = outbox;

// Right after a counter sale / refund. Never throws: the sale is already safe in the database.
export async function afterSale(db, env, orderId, branchId) {
  try {
    const store = await getStore(db);
    if (!store.enabled) return;
    const { profile } = await profileOfBranch(db, branchId);
    const row = await outbox.enqueue(db, {
      kind: 'sale',
      refId: orderId,
      orderId,
      branchId,
      env: store.mode,
      extra: { profile_id: profile?.id || null },
    });
    await outbox.attempt(db, env, row.id, { timeoutMs: 8000 });
  } catch (error) {
    log.error('fbr.afterSale_failed', { order: orderId, error }); // kept for the retry queue / the admin screen
  }
}
export async function afterRefund(db, env, refundId, orderId, branchId) {
  try {
    const store = await getStore(db);
    if (!store.enabled) return;
    const sale = await db.first(
      "SELECT id, env FROM fbr_invoices WHERE kind = 'sale' AND ref_id = ?",
      [orderId],
    );
    if (!sale) return; // sold before FBR was switched on: nothing to credit
    const { profile } = await profileOfBranch(db, branchId);
    const row = await outbox.enqueue(db, {
      kind: 'note',
      refId: refundId,
      orderId,
      branchId,
      env: sale.env || store.mode,
      extra: { profile_id: profile?.id || null },
    });
    await outbox.attempt(db, env, row.id, { timeoutMs: 8000 });
  } catch (error) {
    log.error('fbr.afterRefund_failed', { order: orderId, refund: refundId, error });
  }
}

export async function list(db, { status, q: query, page = 1, limit = 30 } = {}) {
  const where = [];
  const params = [];
  if (status && status !== 'all') {
    if (status === 'pending') where.push("i.status IN ('pending', 'sending')");
    else {
      where.push('i.status = ?');
      params.push(status);
    }
  }
  if (query) {
    where.push('(o.order_number LIKE ? OR i.invoice_number LIKE ?)');
    params.push(`%${query}%`, `%${query}%`);
  }
  const item = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const max = Math.max(1, Number(page) || 1);
  const min = Math.min(100, Math.max(1, Number(limit) || 30));
  const [rows, total] = await Promise.all([
    db.all(
      `SELECT i.id, i.kind, i.order_id, i.status, i.attempts, i.next_try_at, i.invoice_number, i.ref_invoice_number, i.posted_at, i.total, i.tax, i.env, i.error_code, i.error, i.created_at,
              o.order_number, b.name AS branch_name
       FROM fbr_invoices i JOIN orders o ON o.id = i.order_id LEFT JOIN branches b ON b.id = i.branch_id ${item}
       ORDER BY i.created_at DESC LIMIT ? OFFSET ?`,
      [...params, min, (max - 1) * min],
    ),
    db.first(
      `SELECT COUNT(*) AS n FROM fbr_invoices i JOIN orders o ON o.id = i.order_id ${item}`,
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
  const row = await db.first('SELECT * FROM fbr_invoices WHERE id = ?', [id]);
  if (!row) return null;
  const callback = (text) => {
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };
  return {
    ...row,
    request: callback(row.request),
    response: callback(row.response),
    meta: undefined,
  };
}

// What the receipt prints.
export async function receiptInfo(db, orderId) {
  const rows = await db
    .all(
      'SELECT id, kind, ref_id, status, invoice_number, ref_invoice_number, env, error, posted_at FROM fbr_invoices WHERE order_id = ? ORDER BY created_at',
      [orderId],
    )
    .catch(() => []);
  const sale = rows.find((record) => record.kind === 'sale');
  if (!sale) return null;
  const store = await getStore(db);
  const row = await db.first('SELECT f.branch_id FROM order_fulfilment f WHERE f.order_id = ?', [
    orderId,
  ]);
  const { posId } = await profileOfBranch(db, row?.branch_id);
  return {
    status: sale.status === 'sending' ? 'pending' : sale.status,
    invoice_number: sale.invoice_number || null,
    env: sale.env,
    mock: sale.env === 'mock',
    pos_id: posId || null,
    note: sale.status === 'rejected' ? sale.error : null,
    credit_notes: rows
      .filter((record) => record.kind === 'note')
      .map((record) => ({
        refund_id: record.ref_id,
        status: record.status === 'sending' ? 'pending' : record.status,
        invoice_number: record.invoice_number || null,
      })),
    enabled: store.enabled,
  };
}
