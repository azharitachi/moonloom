// Bank transfer payments (and the fallback for JazzCash when it does not confirm): the shopper sends a picture of the receipt, the admin looks at it and marks the order paid.
// Cash on delivery orders become paid when the courier hands the cash over at the door (see courier/index.js).
import { HttpError, badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import * as validate from '../../lib/validate.js';

const TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const MAX_MB = 6;
const MAX_OPEN = 5; // proofs waiting for a decision, per order

// Upsert that works on SQLite and Postgres. Used inside a batch.
export const markPaidStatement = (
  orderId,
  { via, amount, note = '', by = null, at = nowIso() },
) => [
  `INSERT INTO order_payments (order_id, via, amount, note, by_user, paid_at) VALUES (?, ?, ?, ?, ?, ?)
   ON CONFLICT (order_id) DO UPDATE SET via = excluded.via, amount = excluded.amount, note = excluded.note, by_user = excluded.by_user, paid_at = excluded.paid_at`,
  [orderId, via, Math.max(0, Math.round(Number(amount) || 0)), String(note).slice(0, 300), by, at],
];

const isPaid = async (db, orderId) =>
  !!(await db.first('SELECT order_id FROM order_payments WHERE order_id = ?', [orderId]));

// A bank transfer order is not sent until the money is confirmed.
export async function assertPaidToShip(db, order) {
  if (!['bank_transfer', 'jazzcash'].includes(order.payment_method)) return;
  if (await isPaid(db, order.id)) return;
  if (order.payment_method === 'jazzcash')
    throw new HttpError(
      409,
      'This order is paid online and JazzCash has not confirmed the payment yet. Wait for it, or check the customer receipt and mark it as paid, before sending.',
      {
        code: 'unpaid',
      },
    );
  throw new HttpError(
    409,
    'This order is paid by bank transfer. Check the payment proof and mark it as paid before sending it.',
    {
      code: 'unpaid',
    },
  );
}

// What the order shows: paid, waiting for the admin to check a proof, a proof that was refused, or nothing yet.
export async function forOrders(db, orders) {
  const ids = orders.map((order) => order.id);
  if (!ids.length) return new Map();
  const query = ids.map(() => '?').join(',');
  const [paid, proofs] = await Promise.all([
    db
      .all(
        `SELECT order_id, via, amount, note, paid_at FROM order_payments WHERE order_id IN (${query})`,
        ids,
      )
      .catch(() => []),
    db
      .all(
        `SELECT id, order_id, file_type, reference, amount, status, reject_reason, created_at, reviewed_at FROM order_payment_proofs WHERE order_id IN (${query}) ORDER BY created_at`,
        ids,
      )
      .catch(() => []),
  ]);
  const out = new Map();
  for (const order of orders) {
    const item = paid.find((entry) => entry.order_id === order.id);
    const mine = proofs
      .filter((proof) => proof.order_id === order.id)
      .map(({ order_id, ...entry }) => entry);
    const last = mine[mine.length - 1];
    let status = 'unpaid';
    if (item) status = 'paid';
    else if (order.payment_method === 'cod') status = 'cod';
    else if (last?.status === 'submitted') status = 'proof_sent';
    else if (last?.status === 'rejected') status = 'proof_rejected';
    else if (order.payment_method === 'jazzcash') status = 'online_pending';
    out.set(order.id, {
      status,
      via: item?.via || null,
      paid_at: item?.paid_at || null,
      amount: item?.amount ?? null,
      note: item?.note || '',
      proofs: mine,
    });
  }
  return out;
}

// The picture goes to a private place in R2 (/api/media never serves it); only the admin route below opens it.
async function storeProof(env, file) {
  if (!env.MEDIA) throw new HttpError(501, 'Uploading is not switched on for this store yet.');
  if (!file || typeof file === 'string')
    throw badRequest('Attach a photo or PDF of the transfer receipt');
  const ext = TYPES[file.type];
  if (!ext) throw badRequest('Use a JPG, PNG or WebP photo, or a PDF');
  if (file.size > MAX_MB * 1024 * 1024) throw badRequest(`The file can be up to ${MAX_MB} MB`);
  if (file.size < 200) throw badRequest('That file looks empty');
  const key = `proofs/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return { key, type: file.type };
}

// `order` is already proven to be the shopper's (order number + phone, or their account).
export async function submitProof(db, env, order, form) {
  if (!['bank_transfer', 'jazzcash'].includes(order.payment_method))
    throw badRequest('This order is paid on delivery. There is nothing to upload.');
  if (['cancelled', 'returned'].includes(order.status))
    throw badRequest('This order was cancelled.');
  if (await isPaid(db, order.id)) throw badRequest('This order is already marked as paid.');
  const waiting = await db.first(
    "SELECT COUNT(*) AS n FROM order_payment_proofs WHERE order_id = ? AND status = 'submitted'",
    [order.id],
  );
  if (Number(waiting?.n) >= MAX_OPEN)
    throw badRequest('Your receipts are being checked. Please wait for the shop to reply.');
  const reference =
    validate.text(form.get('reference'), 'Transaction id or sender name', {
      max: 80,
      required: false,
    }) || null;
  const rawAmount = String(form.get('amount') || '').replace(/[,\s]/g, '');
  const amount = rawAmount ? validate.int(rawAmount, 'Amount', { min: 1, max: 100000000 }) : null;
  const currentStoreProof = await storeProof(env, form.get('file'));
  const id = newId();
  await db.run(
    `INSERT INTO order_payment_proofs (id, order_id, file_key, file_type, reference, amount, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'submitted', ?)`,
    [id, order.id, currentStoreProof.key, currentStoreProof.type, reference, amount, nowIso()],
  );
  return { id };
}

// Admin: open the picture.
export async function proofFile(db, env, orderId, proofId) {
  const row = await db.first('SELECT * FROM order_payment_proofs WHERE id = ? AND order_id = ?', [
    proofId,
    orderId,
  ]);
  if (!row) throw notFound('Payment proof not found');
  const obj = env.MEDIA && (await env.MEDIA.get(row.file_key));
  if (!obj) throw notFound('The file is missing');
  return new Response(obj.body, {
    headers: {
      'Content-Type': row.file_type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}

// Admin: the money arrived. With a proof id the proof is accepted; without one the admin confirms it by hand (for example a transfer
// seen in the bank app, or cash paid at the shop).
export async function markPaid(db, order, { proofId, amount, note, by }) {
  if (['cancelled', 'returned'].includes(order.status))
    throw badRequest('This order was cancelled.');
  if (await isPaid(db, order.id)) throw badRequest('This order is already marked as paid.');
  const now = nowIso();
  const stmts = [];
  const paidAmount =
    amount === undefined || amount === '' || amount === null
      ? order.total
      : validate.int(amount, 'Amount', { min: 0, max: 100000000 });
  if (proofId) {
    const row = await db.first('SELECT * FROM order_payment_proofs WHERE id = ? AND order_id = ?', [
      proofId,
      order.id,
    ]);
    if (!row) throw notFound('Payment proof not found');
    stmts.push([
      "UPDATE order_payment_proofs SET status = 'accepted', reviewed_at = ? WHERE id = ?",
      [now, proofId],
    ]);
  }
  stmts.push(
    [
      "UPDATE order_payment_proofs SET status = 'accepted', reviewed_at = ? WHERE order_id = ? AND status = 'submitted'",
      [now, order.id],
    ],
    markPaidStatement(order.id, {
      via: proofId ? 'proof' : 'manual',
      amount: paidAmount,
      note: validate.text(note, 'Note', { max: 300, required: false }),
      by,
      at: now,
    }),
  );
  await db.batch(stmts);
}

export async function rejectProof(db, order, proofId, reason) {
  const text = validate.text(reason, 'Reason', { max: 300 });
  const row = await db.first('SELECT * FROM order_payment_proofs WHERE id = ? AND order_id = ?', [
    proofId,
    order.id,
  ]);
  if (!row) throw notFound('Payment proof not found');
  if (row.status !== 'submitted') throw badRequest('This receipt was already checked.');
  await db.run(
    "UPDATE order_payment_proofs SET status = 'rejected', reject_reason = ?, reviewed_at = ? WHERE id = ?",
    [text, nowIso(), proofId],
  );
}

// A mistake: the money did not arrive after all. Only for payments the admin confirmed (not cash taken by a courier).
export async function undoPaid(db, order) {
  const row = await db.first('SELECT via FROM order_payments WHERE order_id = ?', [order.id]);
  if (!row) throw badRequest('This order is not marked as paid.');
  if (row.via === 'cod') throw badRequest('This cash was collected by the courier.');
  if (['shipped', 'delivered'].includes(order.status))
    throw badRequest('This order has already been sent.');
  await db.run('DELETE FROM order_payments WHERE order_id = ?', [order.id]);
}
