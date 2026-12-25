// A reliable outbox for things that must reach an outside system after a sale (an invoice to FBR, to PRA, to SRB, to KPRA).
// The sale is already safe in the database; this keeps a row for each message and tries again until it is accepted:
//   pending   waiting (first try, or the other side could not be reached; tried again later)
//   sending   being sent right now (a lock, so two workers never send the same one)
//   posted    accepted
//   rejected  the other side (or our setup) said no; fix the cause, then press Retry
// The outbox knows nothing about any one system. Each user supplies `process(row, ctx)`, which does one send and returns an outcome:
//   posted(fields)                        accepted; `fields` are columns to save (invoice number ...)
//   retry(message, fields, { rewind })     could not be reached / a temporary fault; `rewind` does not count this try
//   reject(code, message, fields)          refused for good
// Anything `process` throws is a bug on our side: it is logged and retried, not lost. A `SetupError` is a problem the owner can fix.
import { newId, nowIso } from '../../lib/ids.js';
import { log } from '../../lib/log.js';

export const posted = (fields = {}) => ({ type: 'posted', fields });
export const retry = (message, fields = {}, opts = {}) => ({
  type: 'retry',
  message,
  fields,
  rewind: !!opts.rewind,
});
export const reject = (code, message, fields = {}) => ({
  type: 'rejected',
  code: String(code ?? ''),
  message,
  fields,
});

// something the owner can fix (a missing token, a missing code): shown on the admin page and rejected, never retried by itself
export class SetupError extends Error {}

const IDENT = /^[a-z_]+$/;
const cut = (value, number = 8000) =>
  value == null
    ? null
    : String(typeof value === 'string' ? value : JSON.stringify(value)).slice(0, number);
export { cut };

export function createOutbox({
  table,
  name,
  process,
  backoffMin = [1, 5, 15, 60, 360],
  giveUp = 40,
  lockMs = 60000,
}) {
  if (!IDENT.test(table)) throw new Error(`bad outbox table name: ${table}`); // interpolated into SQL: only ever our own constant
  const again = (db, id) => db.first(`SELECT * FROM ${table} WHERE id = ?`, [id]);

  // `extra` holds this system's own columns (profile_id, authority ...). One row per (kind, ref_id): asking twice is harmless.
  async function enqueue(db, { kind, refId, orderId, branchId, env, extra = {} }) {
    const now = nowIso();
    const cols = [
      'id',
      'kind',
      'ref_id',
      'order_id',
      'branch_id',
      'env',
      'status',
      'attempts',
      'created_at',
      'updated_at',
      ...Object.keys(extra),
    ];
    if (!cols.every((col) => IDENT.test(col))) throw new Error('bad outbox column');
    await db.run(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT (kind, ref_id) DO NOTHING`,
      [
        newId(),
        kind,
        refId,
        orderId,
        branchId || null,
        env,
        'pending',
        0,
        now,
        now,
        ...Object.values(extra),
      ],
    );
    return db.first(`SELECT * FROM ${table} WHERE kind = ? AND ref_id = ?`, [kind, refId]);
  }

  // One try. `force` also retries a rejected one (the owner pressed Retry). Never throws for the other side's problems.
  async function attempt(db, env, id, { force = false, timeoutMs = 10000 } = {}) {
    const now = nowIso();
    const took = await db.run(
      `UPDATE ${table} SET status = 'sending', locked_until = ?, attempts = attempts + 1, updated_at = ?
       WHERE id = ? AND (status = 'pending' OR (status = 'sending' AND locked_until < ?) OR (? = 1 AND status = 'rejected'))`,
      [new Date(Date.now() + lockMs).toISOString(), now, id, now, force ? 1 : 0],
    );
    if (!took.changes) return again(db, id);
    const row = await again(db, id);
    const save = (item) => {
      const cols = Object.keys(item);
      if (!cols.every((col) => IDENT.test(col))) throw new Error('bad outbox column');
      return db.run(
        `UPDATE ${table} SET ${cols.map((col) => `${col} = ?`).join(', ')}, updated_at = ?, locked_until = NULL WHERE id = ?`,
        [...cols.map((col) => item[col]), nowIso(), id],
      );
    };
    const tag = { outbox: name, id, kind: row.kind, order: row.order_id, attempt: row.attempts };
    let out;
    try {
      out = await process(row, { db, env, timeoutMs });
    } catch (error) {
      if (error instanceof SetupError) out = reject('setup', error.message);
      else {
        log.error('outbox.bug', { ...tag, error });
        out = retry(`Something went wrong on our side: ${String(error?.message).slice(0, 200)}`);
      }
    }
    try {
      if (out.type === 'posted') {
        await save({
          ...out.fields,
          status: 'posted',
          posted_at: nowIso(),
          error_code: null,
          error: null,
          next_try_at: null,
        });
        log.info('outbox.posted', tag);
      } else if (out.type === 'rejected') {
        await save({ ...out.fields, status: 'rejected', error_code: out.code, error: out.message });
        log.warn('outbox.rejected', { ...tag, code: out.code, message: out.message });
      } else if (row.attempts >= giveUp && !out.rewind) {
        const message =
          'It could not be sent for too long. Press Retry when the other side is back.';
        await save({ ...out.fields, status: 'rejected', error_code: '', error: message });
        log.warn('outbox.gave_up', { ...tag, last: out.message });
      } else {
        const at = out.rewind ? Math.max(0, row.attempts - 1) : row.attempts;
        await save({
          ...out.fields,
          status: 'pending',
          attempts: at,
          next_try_at: new Date(
            Date.now() + backoffMin[Math.min(Math.max(at - 1, 0), backoffMin.length - 1)] * 60000,
          ).toISOString(),
          error_code: '',
          error: out.message,
        });
        log.info('outbox.retry', { ...tag, message: out.message });
      }
    } catch (error) {
      // the save itself failed: the lock expires by itself and the row is picked up again
      log.error('outbox.save_failed', { ...tag, error });
    }
    return again(db, id);
  }

  async function flushDue(db, env, limit = 5) {
    const now = nowIso();
    const due = await db
      .all(
        `SELECT id FROM ${table} WHERE (status = 'pending' AND (next_try_at IS NULL OR next_try_at <= ?)) OR (status = 'sending' AND locked_until < ?)
         ORDER BY created_at LIMIT ?`,
        [now, now, Math.min(Math.max(Number(limit) || 5, 1), 50)],
      )
      .catch(() => []);
    let sent = 0;
    for (const item of due)
      if ((await attempt(db, env, item.id, { timeoutMs: 8000 }))?.status === 'posted') sent += 1;
    return { tried: due.length, posted: sent };
  }
  async function retryOne(db, env, id) {
    if (!(await db.first(`SELECT id FROM ${table} WHERE id = ?`, [id]))) return null;
    return attempt(db, env, id, { force: true });
  }
  async function retryAll(db, env, statuses = ['pending', 'rejected']) {
    const rows = await db.all(
      `SELECT id FROM ${table} WHERE status IN (${statuses.map(() => '?').join(',')}) ORDER BY created_at LIMIT 50`,
      statuses,
    );
    const out = { tried: rows.length, posted: 0 };
    for (const row of rows)
      if ((await attempt(db, env, row.id, { force: true }))?.status === 'posted') out.posted += 1;
    return out;
  }
  async function counts(db) {
    const rows = await db
      .all(
        `SELECT status, COUNT(*) AS n, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(tax), 0) AS tax FROM ${table} GROUP BY status`,
      )
      .catch(() => []);
    const out = {
      pending: 0,
      sending: 0,
      posted: 0,
      rejected: 0,
      dismissed: 0,
      posted_total: 0,
      posted_tax: 0,
    };
    for (const row of rows) {
      out[row.status] = Number(row.n);
      if (row.status === 'posted') {
        out.posted_total = Number(row.total);
        out.posted_tax = Number(row.tax);
      }
    }
    out.pending += out.sending;
    return out;
  }
  // The owner handled a rejected one elsewhere (for example in the authority's portal): it stops counting as a problem.
  async function dismiss(db, id) {
    const result = await db.run(
      `UPDATE ${table} SET status = 'dismissed', updated_at = ? WHERE id = ? AND status = 'rejected'`,
      [nowIso(), id],
    );
    return !!result.changes;
  }
  return { enqueue, attempt, flushDue, retry: retryOne, retryAll, counts, dismiss };
}
