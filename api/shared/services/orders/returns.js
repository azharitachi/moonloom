// Returns: who can return what and for how long, requests, and the admin's decision.
import { branchStockStatements } from '../fulfilment/index.js';
import { restoreForOrder } from '../stock/ledger.js';
import { newId, nowIso } from '../../lib/ids.js';
import { badRequest, forbidden, notFound } from '../../lib/http.js';
import { LIMITS as limits } from '../../lib/limits.js';
import * as loyalty from '../loyalty/index.js';
import * as validate from '../../lib/validate.js';
import * as orders from '../../repos/orderRepo.js';
import * as settingsRepo from '../../repos/settingsRepo.js';

export const RETURN_REASONS = [
  'Wrong item',
  'Damaged or defective',
  'Does not fit',
  'Not as described',
  'Changed my mind',
  'Other',
];
const OPEN = ['requested', 'approved', 'received']; // a rejected return frees its items to be asked for again
const DAY = 86400000;
export const MAX_MEDIA = 5;
const MEDIA_URL = /^\/api\/media\/returns\/[0-9a-f-]{36}\.(jpg|png|webp|mp4|webm|mov)$/;

// Only files this store uploaded for returns are accepted (never an outside address).
function pickMedia(list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list) || list.length > MAX_MEDIA)
    throw badRequest(`You can attach up to ${MAX_MEDIA} photos or videos`);
  return [...new Set(list.map(String))].map((url) => {
    const match = MEDIA_URL.exec(url);
    if (!match) throw badRequest('One of the attached files is not valid. Please upload it again.');
    return { url, kind: ['mp4', 'webm', 'mov'].includes(match[1]) ? 'video' : 'image' };
  });
}

const returnDays = (settings) => Math.max(0, Math.min(365, Number(settings.return_days) || 0));

// How many of each order line are already in a return that is not rejected.
function taken(order) {
  const lookup = new Map();
  for (const currentReturn of order.returns || [])
    if (OPEN.includes(currentReturn.status))
      for (const item of currentReturn.items)
        lookup.set(item.item_id, (lookup.get(item.item_id) || 0) + item.qty);
  return lookup;
}

// Validates [{ id, qty }] against what was bought and what is already in a return; prices come from the order, never the browser.
function pickItems(order, input) {
  if (!Array.isArray(input) || !input.length)
    throw badRequest('Choose at least one item to return');
  const used = taken(order);
  const out = [];
  const seen = new Set();
  for (const row of input) {
    const line = order.items.find((item) => item.id === row?.id);
    if (!line || seen.has(line.id)) throw badRequest('That item is not part of this order');
    seen.add(line.id);
    const qty = validate.int(row.qty, 'Quantity', { min: 1, max: 1000 });
    const left = line.qty - (used.get(line.id) || 0);
    if (qty > left)
      throw badRequest(
        left > 0
          ? `You can return at most ${left} of “${line.name}”`
          : `“${line.name}” is already in a return`,
      );
    out.push({
      item_id: line.id,
      variant_id: line.variant_id,
      name: line.name,
      size: line.size,
      color: line.color,
      extra: line.extra,
      qty,
      price: line.price,
    });
  }
  return out;
}
const worth = (items) => items.reduce((total, item) => total + item.price * item.qty, 0);

// When can this order still be returned? { ok, until, reason }
export function eligibility(order, settings, now = Date.now()) {
  const days = returnDays(settings);
  if (!days)
    return { ok: false, reason: 'This store does not take returns online. Please contact us.' };
  if (order.status !== 'delivered')
    return { ok: false, reason: 'Only delivered orders can be returned.' };
  const until = new Date(new Date(order.delivered_at || order.created_at).getTime() + days * DAY);
  if (now > until.getTime())
    return {
      ok: false,
      reason: `The ${days}-day return period for this order has ended. Please contact us.`,
      until: until.toISOString(),
    };
  const used = taken(order);
  if (order.items.every((item) => (used.get(item.id) || 0) >= item.qty))
    return { ok: false, reason: 'Everything in this order is already in a return.' };
  return { ok: true, until: until.toISOString() };
}

// ---- customer ----
export async function requestReturn(db, userId, orderId, body) {
  const order = await orders.findById(db, orderId);
  if (!order || order.user_id !== userId) throw notFound('Order not found');
  return createReturn(db, order, body);
}

// Shared by signed-in customers and guests who proved the order is theirs (order number + phone, see trackService).
export async function createReturn(db, order, body) {
  if (order.fulfilment?.method === 'walkin')
    throw badRequest('This is a counter sale. Refund it at the till (POS → Sales → Refund).');
  const orderId = order.id;
  const currentEligibility = eligibility(order, await settingsRepo.getAll(db));
  if (!currentEligibility.ok) throw forbidden(currentEligibility.reason);
  const reason = String(body.reason || '');
  if (!RETURN_REASONS.includes(reason)) throw badRequest('Choose a reason for the return');
  const items = pickItems(order, body.items);
  const media = pickMedia(body.media);
  const now = nowIso();
  const id = newId();
  await db.batch([
    [
      `INSERT INTO order_returns (id, order_id, status, reason, note, seller_note, items, refund, restocked, by_seller, created_at, updated_at)
      VALUES (?, ?, 'requested', ?, ?, '', ?, ?, 0, 0, ?, ?)`,
      [
        id,
        orderId,
        reason,
        validate.text(body.note, 'Note', { max: limits.riderNote, required: false }),
        JSON.stringify(items),
        worth(items),
        now,
        now,
      ],
    ],
    ...media.map((item) => [
      'INSERT INTO order_return_media (id, return_id, url, kind, created_at) VALUES (?, ?, ?, ?, ?)',
      [newId(), id, item.url, item.kind, now],
    ]),
  ]);
  return { order: await orders.findById(db, orderId), returnId: id };
}

// ---- seller ----
// Seller records a return straight away ("mark as returned"): items are back, refund noted.
export async function recordReturn(db, orderId, body) {
  const order = await orders.findById(db, orderId);
  if (!order) throw notFound('Order not found');
  if (order.status !== 'delivered')
    throw badRequest('Only a delivered order can be marked as returned');
  const items = pickItems(order, body.items);
  const id = newId();
  const now = nowIso();
  const reason = RETURN_REASONS.includes(body.reason) ? body.reason : 'Other';
  const refund =
    body.refund === undefined || body.refund === ''
      ? worth(items)
      : validate.int(body.refund, 'Refund', { min: 0, max: 100000000 });
  await db.run(
    `INSERT INTO order_returns (id, order_id, status, reason, note, seller_note, items, refund, restocked, by_seller, created_at, updated_at)
    VALUES (?, ?, 'requested', ?, '', '', ?, ?, 0, 1, ?, ?)`,
    [id, orderId, reason, JSON.stringify(items), refund, now, now],
  );
  return finish(db, id, { restock: body.restock !== false, refund, note: body.note });
}

// action: approve | reject | receive.  receive = the parcel is back: optional restock, the refund amount and a note on how it was paid.
export async function decide(db, returnId, body) {
  const row = await db.first('SELECT * FROM order_returns WHERE id = ?', [returnId]);
  if (!row) throw notFound('Return not found');
  const { action } = body;
  const note = validate.text(body.note, 'Note', { max: 500, required: false });
  const now = nowIso();
  if (action === 'approve') {
    if (row.status !== 'requested') throw badRequest('This return was already handled');
    await db.run(
      "UPDATE order_returns SET status = 'approved', seller_note = ?, updated_at = ? WHERE id = ?",
      [note || row.seller_note, now, returnId],
    );
  } else if (action === 'reject') {
    if (!['requested', 'approved'].includes(row.status))
      throw badRequest('This return was already handled');
    if (!note) throw badRequest('Tell the customer why the return is refused');
    await db.run(
      "UPDATE order_returns SET status = 'rejected', seller_note = ?, updated_at = ? WHERE id = ?",
      [note, now, returnId],
    );
  } else if (action === 'receive') {
    if (!['requested', 'approved'].includes(row.status))
      throw badRequest('This return was already handled');
    const refund =
      body.refund === undefined || body.refund === ''
        ? row.refund
        : validate.int(body.refund, 'Refund', { min: 0, max: 100000000 });
    return finish(db, returnId, { restock: body.restock !== false, refund, note });
  } else throw badRequest('Unknown action');
  return { order: await orders.findById(db, row.order_id), ret: await get(db, returnId) };
}

const get = async (db, id) => {
  const row = await db.first('SELECT * FROM order_returns WHERE id = ?', [id]);
  return row && { ...row, items: JSON.parse(row.items) };
};

// Marks a return received: stock back (if asked), refund saved, and the order becomes "returned" once every item is back.
async function finish(db, returnId, { restock, refund, note }) {
  const response = await get(db, returnId);
  const order = await orders.findById(db, response.order_id);
  const now = nowIso();
  const stmts = [
    [
      `UPDATE order_returns SET status = 'received', refund = ?, restocked = ?, seller_note = ?, updated_at = ? WHERE id = ?`,
      [
        refund,
        restock ? 1 : 0,
        String(note || '').slice(0, 500) || response.seller_note,
        now,
        returnId,
      ],
    ],
  ];
  if (restock)
    stmts.push(
      ...orders.restockStatements(response.items),
      ...branchStockStatements(order.fulfilment?.branch_id, response.items, -1, {
        kind: 'return',
        ref: { type: 'order', id: order.id },
        note: 'Customer return',
      }),
    ); // goods go back to the branch that sent them
  if (restock && order.fulfilment?.branch_id)
    stmts.push(
      ...(await restoreForOrder(
        db,
        order.fulfilment.branch_id,
        order.id,
        response.items.map((item) => ({ variant_id: item.variant_id, qty: item.qty })),
      )),
    );
  // every unit of every line is in a received return -> the whole order is returned
  const back = new Map();
  for (const item of [
    ...order.returns.filter(
      (currentReturn) => currentReturn.status === 'received' && currentReturn.id !== returnId,
    ),
    response,
  ])
    for (const entry of item.items)
      back.set(entry.item_id, (back.get(entry.item_id) || 0) + entry.qty);
  // loyalty points: the share of the order that came back takes its points back
  const goods = order.items.reduce((total, item) => total + item.price * item.qty, 0);
  const gone = order.items.reduce(
    (total, item) => total + item.price * Math.min(item.qty, back.get(item.id) || 0),
    0,
  );
  stmts.push(...(await loyalty.undoStatements(db, order.id, goods > 0 ? gone / goods : 1)));
  if (
    order.status === 'delivered' &&
    order.items.every((item) => (back.get(item.id) || 0) >= item.qty)
  ) {
    stmts.push(
      ['UPDATE orders SET status = ? WHERE id = ?', ['returned', order.id]],
      orders.eventStatement(order.id, 'returned', now),
    );
  }
  await db.batch(stmts);
  return { order: await orders.findById(db, order.id), ret: await get(db, returnId) };
}
