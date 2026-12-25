// Moving stock between places: a branch asks a warehouse (or a warehouse pushes), the sender approves, sends, and the receiver confirms.
// requested -> approved -> dispatched -> received   (also rejected, cancelled)
// Stock leaves the sender when it is DISPATCHED and reaches the receiver when it is RECEIVED; in between it is "on the way".
import { badRequest, conflict, forbidden, notFound } from '../../../shared/lib/http.js';
import { newId, nowIso } from '../../../shared/lib/ids.js';
import { parseExtra } from '../../../shared/lib/options.js';
import * as ledger from '../../../shared/services/stock/ledger.js';
import { isAdmin, mayUse, useLocation } from './ops.js';

const inList = (length) => Array(length).fill('?').join(',');
const by = (actor) => ledger.byOf(actor.user);
const ref = (transfer) => ({ type: 'transfer', id: transfer.id });
const whole = (value, name, max = 1_000_000) => {
  const number = Number(value);
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    !Number.isInteger(number) ||
    number < 0 ||
    number > max
  )
    throw badRequest(`${name} must be a whole number, 0 or more`);
  return number;
};
const event = (id, status, note, who) => [
  'INSERT INTO stock_transfer_events (id, transfer_id, status, note, by_name, at) VALUES (?, ?, ?, ?, ?, ?)',
  [newId(), id, status, note || null, who.name, nowIso()],
];

const SELECT = `SELECT t.*,
  CASE t.from_type WHEN 'branch' THEN (SELECT name FROM branches WHERE id = t.from_id) ELSE (SELECT name FROM warehouses WHERE id = t.from_id) END AS from_name,
  CASE t.to_type WHEN 'branch' THEN (SELECT name FROM branches WHERE id = t.to_id) ELSE (SELECT name FROM warehouses WHERE id = t.to_id) END AS to_name,
  (SELECT COUNT(*) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS lines,
  (SELECT COALESCE(SUM(qty_requested), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS units_requested,
  (SELECT COALESCE(SUM(COALESCE(qty_sent, 0)), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS units_sent,
  (SELECT COALESCE(SUM(COALESCE(qty_received, 0)), 0) FROM stock_transfer_items i WHERE i.transfer_id = t.id) AS units_received
  FROM stock_transfers t`;

const sees = (actor, transfer) =>
  isAdmin(actor) ||
  mayUse(actor, { type: transfer.from_type, id: transfer.from_id }) ||
  mayUse(actor, { type: transfer.to_type, id: transfer.to_id });
const isSender = (actor, transfer) =>
  isAdmin(actor) || mayUse(actor, { type: transfer.from_type, id: transfer.from_id });
const isReceiver = (actor, transfer) =>
  isAdmin(actor) || mayUse(actor, { type: transfer.to_type, id: transfer.to_id });

// What a place can really give right now, per variant: the stock it holds, and (for products with an expiry date)
// how much of that is still sellable today. A sender needs this when deciding how much to approve.
export async function availability(db, loc, variantIds) {
  const ids = [...new Set(variantIds.map(String))];
  const out = new Map(ids.map((id) => [id, { stock: 0, sellable: 0 }]));
  if (!ids.length) return out;
  const table =
    loc.type === 'branch' ? ['branch_stock', 'branch_id'] : ['warehouse_stock', 'warehouse_id'];
  const rows = await db.all(
    `SELECT variant_id, stock FROM ${table[0]} WHERE ${table[1]} = ? AND variant_id IN (${inList(ids.length)})`,
    [loc.id, ...ids],
  );
  for (const row of rows) out.get(row.variant_id).stock = Number(row.stock);
  const tracked = await ledger.trackedSet(db, ids);
  for (const id of ids) out.get(id).sellable = out.get(id).stock;
  if (tracked.size) {
    const transfer = [...tracked];
    const records = await db.all(
      `SELECT variant_id, SUM(qty) AS n FROM stock_batches WHERE loc_type = ? AND loc_id = ? AND variant_id IN (${inList(transfer.length)}) AND status = 'active' AND qty > 0 AND (expiry_date IS NULL OR expiry_date >= ?) GROUP BY variant_id`,
      [loc.type, loc.id, ...transfer, ledger.today()],
    );
    for (const id of transfer) out.get(id).sellable = 0;
    for (const item of records) out.get(item.variant_id).sellable = Number(item.n);
  }
  return out;
}

export async function list(db, actor, query = {}) {
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('((t.from_type = ? AND t.from_id = ?) OR (t.to_type = ? AND t.to_id = ?))');
    params.push(actor.loc.type, actor.loc.id, actor.loc.type, actor.loc.id);
  } else if (query.loc_type && query.loc_id) {
    where.push('((t.from_type = ? AND t.from_id = ?) OR (t.to_type = ? AND t.to_id = ?))');
    params.push(query.loc_type, query.loc_id, query.loc_type, query.loc_id);
  }
  if (query.status === 'open') where.push("t.status IN ('requested', 'approved', 'dispatched')");
  else if (query.status) {
    where.push('t.status = ?');
    params.push(query.status);
  }
  if (query.direction === 'in' && !isAdmin(actor))
    where.push('t.to_type = ? AND t.to_id = ?') && params.push(actor.loc.type, actor.loc.id);
  if (query.direction === 'out' && !isAdmin(actor))
    where.push('t.from_type = ? AND t.from_id = ?') && params.push(actor.loc.type, actor.loc.id);
  const currentWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Number(query.limit) || 20);
  const rows = await db.all(
    `${SELECT.replace('FROM stock_transfers t', `FROM stock_transfers t`)} ${currentWhere} ORDER BY CASE t.status WHEN 'requested' THEN 0 WHEN 'approved' THEN 1 WHEN 'dispatched' THEN 2 ELSE 3 END, t.updated_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  const total = Number(
    (await db.first(`SELECT COUNT(*) AS n FROM stock_transfers t ${currentWhere}`, params))?.n || 0,
  );
  return { items: rows, total, page, limit };
}

export async function get(db, actor, id) {
  const transfer = await db.first(`${SELECT} WHERE t.id = ?`, [id]);
  if (!transfer || !sees(actor, transfer)) throw notFound('Transfer not found');
  const items = await db.all(
    `SELECT i.*, p.name, v.size, v.color, v.extra, v.sku FROM stock_transfer_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE i.transfer_id = ? ORDER BY p.name, v.color, v.size`,
    [id],
  );
  const events = await db.all(
    'SELECT status, note, by_name, at FROM stock_transfer_events WHERE transfer_id = ? ORDER BY at, id',
    [id],
  );
  // While nothing has left yet, show what the sender holds now, so the decision is made with the real number in front of it.
  const open = ['requested', 'approved'].includes(transfer.status);
  const have = open
    ? await availability(
        db,
        { type: transfer.from_type, id: transfer.from_id },
        items.map((item) => item.variant_id),
      )
    : new Map();
  return {
    ...transfer,
    mine: { send: isSender(actor, transfer), receive: isReceiver(actor, transfer) },
    items: items.map((item) => ({
      ...item,
      extra: parseExtra(item.extra),
      batches: item.batches ? JSON.parse(item.batches) : [],
      ...(open
        ? {
            available: have.get(item.variant_id)?.sellable ?? 0,
            on_hand: have.get(item.variant_id)?.stock ?? 0,
          }
        : {}),
    })),
    events,
  };
}
const load = async (db, actor, id) => {
  const transfer = await db.first('SELECT * FROM stock_transfers WHERE id = ?', [id]);
  if (!transfer || !sees(actor, transfer)) throw notFound('Transfer not found');
  return transfer;
};

// body: { from_type, from_id, to_type, to_id, note, items: [{ variant_id, qty }] }
// A branch asks a warehouse. A warehouse can also send to a branch or another warehouse (then it is already approved by the sender).
export async function create(db, actor, body = {}) {
  await ledger.sweepIfActive(db);
  const from = await ledger.requireLocation(db, body.from_type, body.from_id);
  const to = await ledger.requireLocation(db, body.to_type, body.to_id);
  if (from.type === to.type && from.id === to.id) throw badRequest('Choose two different places.');
  if (from.type === 'branch')
    throw badRequest(
      'Stock is requested from a warehouse. A branch cannot send stock to another place.',
    );
  if (!from.active || !to.active) throw badRequest('One of these places is switched off.');
  const sending = mayUse(actor, from);
  const asking = mayUse(actor, to);
  if (!isAdmin(actor) && !sending && !asking)
    throw forbidden('You can only request stock for your own place, or send from it.');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw badRequest('Add at least one item.');
  if (items.length > 200) throw badRequest('Too many rows at once');
  const merged = new Map();
  for (const [key, value] of items.entries()) {
    const currentWhole = whole(value.qty, `Row ${key + 1}: quantity`);
    if (currentWhole < 1) throw badRequest(`Row ${key + 1}: quantity must be at least 1.`);
    merged.set(
      String(value.variant_id),
      (merged.get(String(value.variant_id)) || 0) + currentWhole,
    );
  }
  const known = new Set(
    (
      await db.all(`SELECT id FROM product_variants WHERE id IN (${inList(merged.size)})`, [
        ...merged.keys(),
      ])
    ).map((item) => item.id),
  );
  for (const id of merged.keys())
    if (!known.has(id))
      throw badRequest('One of the items does not exist any more. Reload the page.');
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
  const who = by(actor);
  const id = newId();
  const number = await ledger.docNumber(db, 'TR', 'stock_transfers');
  const now = nowIso();
  // when the sender creates it, nothing is left to approve: it is approved at once, for exactly what they typed
  const pushed = sending && !asking;
  const status = pushed ? 'approved' : 'requested';
  const stmts = [
    [
      `INSERT INTO stock_transfers (id, number, from_type, from_id, to_type, to_id, status, note, requested_by, requested_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        number,
        from.type,
        from.id,
        to.type,
        to.id,
        status,
        note || null,
        who.id,
        who.name,
        now,
        now,
      ],
    ],
    ...[...merged].map(([vid, query]) => [
      'INSERT INTO stock_transfer_items (transfer_id, variant_id, qty_requested, qty_approved) VALUES (?, ?, ?, ?)',
      [id, vid, query, pushed ? query : null],
    ]),
    event(id, status, pushed ? 'Created by the sender' : note, who),
  ];
  await db.batch(stmts);
  return { transfer: await get(db, actor, id) };
}

// items: [{ variant_id, qty }] — what the sender will give. Less than asked is fine: the rest is closed. Zero for a line drops it.
export async function approve(db, actor, id, body = {}) {
  const transfer = await load(db, actor, id);
  if (!isSender(actor, transfer)) throw forbidden('Only the sending place can approve this.');
  if (transfer.status !== 'requested') throw conflict('This request was already handled.');
  const rows = await db.all(
    'SELECT variant_id, qty_requested FROM stock_transfer_items WHERE transfer_id = ?',
    [id],
  );
  const want = new Map(
    (Array.isArray(body.items) ? body.items : []).map((item) => [
      String(item.variant_id),
      item.qty,
    ]),
  );
  const out = rows.map((row) => {
    const query = want.size
      ? want.has(row.variant_id)
        ? whole(want.get(row.variant_id), 'Approved quantity')
        : 0
      : Number(row.qty_requested);
    if (query > Number(row.qty_requested))
      throw badRequest('You cannot approve more than was asked for.');
    return { variant_id: row.variant_id, q: query };
  });
  if (!out.some((item) => item.q > 0))
    throw badRequest('Approve at least one item, or reject the request.');
  // Nobody can approve what the warehouse does not have: the number is checked here, not when the truck is loaded.
  const have = await availability(
    db,
    { type: transfer.from_type, id: transfer.from_id },
    out.map((item) => item.variant_id),
  );
  const names = new Map(
    (
      await db.all(
        `SELECT v.id, p.name FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id IN (${inList(out.length)})`,
        out.map((item) => item.variant_id),
      )
    ).map((item) => [item.id, item.name]),
  );
  for (const item of out) {
    const can = have.get(item.variant_id)?.sellable ?? 0;
    if (item.q > can)
      throw conflict(
        `Only ${can} of ${names.get(item.variant_id) || 'this item'} can be sent from here right now, so ${item.q} cannot be approved.`,
      );
  }
  const who = by(actor);
  const less = out.some((item, index) => item.q < Number(rows[index].qty_requested));
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
  // Sending less than asked needs a reason, so the branch knows what to expect and why.
  if (less && note.length < 3)
    throw badRequest(
      'You are sending less than was asked for. Write the reason, so the branch knows why.',
    );
  await db.batch([
    ...ledger.failIf(
      "EXISTS (SELECT 1 FROM stock_transfers WHERE id = ? AND status <> 'requested')",
      [id],
    ),
    ...out.map((item) => [
      'UPDATE stock_transfer_items SET qty_approved = ? WHERE transfer_id = ? AND variant_id = ?',
      [item.q, id, item.variant_id],
    ]),
    [
      'UPDATE stock_transfers SET status = ?, updated_at = ?, short_reason = ? WHERE id = ?',
      ['approved', nowIso(), less ? note : null, id],
    ],
    event(
      id,
      'approved',
      less ? `Approved less than asked. The rest is closed. Reason: ${note}` : note,
      who,
    ),
  ]);
  return { transfer: await get(db, actor, id) };
}
export async function reject(db, actor, id, note) {
  const transfer = await load(db, actor, id);
  if (!isSender(actor, transfer)) throw forbidden('Only the sending place can reject this.');
  if (!['requested', 'approved'].includes(transfer.status))
    throw conflict('This request was already handled.');
  const number = typeof note === 'string' ? note.trim().slice(0, 300) : '';
  if (!number) throw badRequest('Tell them why it is refused.');
  await db.batch([
    [
      'UPDATE stock_transfers SET status = ?, updated_at = ? WHERE id = ? AND status IN (?, ?)',
      ['rejected', nowIso(), id, 'requested', 'approved'],
    ],
    event(id, 'rejected', number, by(actor)),
  ]);
  return { transfer: await get(db, actor, id) };
}
export async function cancel(db, actor, id) {
  const transfer = await load(db, actor, id);
  const mine =
    isAdmin(actor) || transfer.requested_by === actor.user?.id || isSender(actor, transfer);
  if (!mine) throw forbidden('Only whoever asked for it can cancel this.');
  if (!['requested', 'approved'].includes(transfer.status))
    throw conflict(
      transfer.status === 'dispatched'
        ? 'It is already on the way. Receive it, or ask the receiver to record what arrived.'
        : 'This request was already handled.',
    );
  await db.batch([
    [
      'UPDATE stock_transfers SET status = ?, updated_at = ? WHERE id = ? AND status IN (?, ?)',
      ['cancelled', nowIso(), id, 'requested', 'approved'],
    ],
    event(id, 'cancelled', null, by(actor)),
  ]);
  return { transfer: await get(db, actor, id) };
}

// The goods leave: stock goes down at the sender (the batch that expires first goes first).
// body.items: [{ variant_id, qty }] to send less than was approved (for example when a count found fewer on the shelf); a reason is then required.
export async function dispatch(db, actor, id, body = {}) {
  await ledger.sweepIfActive(db);
  const transfer = await load(db, actor, id);
  if (!isSender(actor, transfer)) throw forbidden('Only the sending place can send this.');
  if (transfer.status !== 'approved')
    throw conflict(
      transfer.status === 'requested'
        ? 'Approve the request first.'
        : 'This transfer was already handled.',
    );
  const from = { type: transfer.from_type, id: transfer.from_id };
  const rows = await db.all(
    `SELECT i.variant_id, i.qty_approved, p.name FROM stock_transfer_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id WHERE i.transfer_id = ? AND COALESCE(i.qty_approved, 0) > 0`,
    [id],
  );
  const tracked = await ledger.trackedSet(
    db,
    rows.map((row) => row.variant_id),
  );
  const who = by(actor);
  const lower = new Map(
    (Array.isArray(body.items) ? body.items : []).map((item) => [
      String(item.variant_id),
      item.qty,
    ]),
  );
  const reason = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
  let cut = false;
  const stmts = [
    ...ledger.failIf(
      "EXISTS (SELECT 1 FROM stock_transfers WHERE id = ? AND status <> 'approved')",
      [id],
    ),
  ];
  for (const row of rows) {
    const approved = Number(row.qty_approved);
    const query = lower.has(row.variant_id)
      ? whole(lower.get(row.variant_id), 'Quantity to send')
      : approved;
    if (query > approved) throw badRequest('You cannot send more than was approved.');
    if (query < approved) cut = true;
    if (query === 0) continue;
    const have = await ledger.stockOf(db, from, row.variant_id);
    if (have < query)
      throw conflict(
        `Not enough of ${row.name} here: ${have} in stock, ${query} to send. Send ${have} instead and write why, or count the stock.`,
      );
    let sent = [];
    if (tracked.has(row.variant_id)) {
      const plan = await ledger.fefoPlan(db, from, row.variant_id, query, row.name);
      stmts.push(...ledger.takeBatchStatements(plan));
      sent = plan.map((item) => ({
        batch_no: item.batch_no,
        expiry_date: item.expiry_date,
        unit_cost: item.unit_cost,
        qty: item.take,
        from_batch: item.id,
      }));
      for (const item of plan)
        stmts.push(
          ...ledger.applyStock({
            loc: from,
            variantId: row.variant_id,
            delta: -item.take,
            kind: 'transfer_out',
            ref: ref(transfer),
            batchId: item.id,
            unitCost: item.unit_cost,
            note: `To ${transfer.to_type === 'branch' ? 'branch' : 'warehouse'} (${transfer.number})`,
            by: who,
          }),
        );
    } else
      stmts.push(
        ...ledger.applyStock({
          loc: from,
          variantId: row.variant_id,
          delta: -query,
          kind: 'transfer_out',
          ref: ref(transfer),
          note: `To ${transfer.to_type === 'branch' ? 'branch' : 'warehouse'} (${transfer.number})`,
          by: who,
        }),
      );
    stmts.push([
      'UPDATE stock_transfer_items SET qty_sent = ?, batches = ? WHERE transfer_id = ? AND variant_id = ?',
      [query, sent.length ? JSON.stringify(sent) : null, id, row.variant_id],
    ]);
  }
  if (cut && reason.length < 3)
    throw badRequest(
      'You are sending less than was approved. Write the reason, so the branch knows why.',
    );
  stmts.push(
    [
      'UPDATE stock_transfers SET status = ?, updated_at = ?, short_reason = COALESCE(?, short_reason) WHERE id = ?',
      ['dispatched', nowIso(), cut ? reason : null, id],
    ],
    event(id, 'dispatched', cut ? `Sent less than approved. Reason: ${reason}` : null, who),
  );
  await db.batch(stmts);
  return { transfer: await get(db, actor, id) };
}

// items: [{ variant_id, qty }] what actually arrived (defaults to everything that was sent). Less than sent is recorded as a discrepancy.
export async function receive(db, actor, id, body = {}) {
  const transfer = await load(db, actor, id);
  if (!isReceiver(actor, transfer)) throw forbidden('Only the receiving place can confirm this.');
  if (transfer.status !== 'dispatched')
    throw conflict(
      transfer.status === 'received'
        ? 'This transfer was already received.'
        : 'It has not been sent yet.',
    );
  const rows = await db.all(
    'SELECT variant_id, qty_sent, batches FROM stock_transfer_items WHERE transfer_id = ? AND COALESCE(qty_sent, 0) > 0',
    [id],
  );
  const got = new Map(
    (Array.isArray(body.items) ? body.items : []).map((item) => [
      String(item.variant_id),
      item.qty,
    ]),
  );
  const to = { type: transfer.to_type, id: transfer.to_id };
  const who = by(actor);
  const tracked = await ledger.trackedSet(
    db,
    rows.map((row) => row.variant_id),
  );
  const stmts = [
    ...ledger.failIf(
      "EXISTS (SELECT 1 FROM stock_transfers WHERE id = ? AND status <> 'dispatched')",
      [id],
    ),
  ];
  let short = 0;
  for (const row of rows) {
    const sent = Number(row.qty_sent);
    const query = got.has(row.variant_id)
      ? whole(got.get(row.variant_id), 'Received quantity')
      : sent;
    if (query > sent)
      throw badRequest(
        'You cannot receive more than was sent. If extra arrived, receive it separately with Receive stock.',
      );
    short += sent - query;
    stmts.push([
      'UPDATE stock_transfer_items SET qty_received = ? WHERE transfer_id = ? AND variant_id = ?',
      [query, id, row.variant_id],
    ]);
    if (query <= 0) continue;
    if (tracked.has(row.variant_id)) {
      let left = query;
      const parts = row.batches
        ? JSON.parse(row.batches)
        : [{ batch_no: 'Transfer', expiry_date: null, unit_cost: null, qty: sent }];
      for (const part of parts) {
        if (left <= 0) break;
        const take = Math.min(left, Number(part.qty));
        left -= take;
        const batch = ledger.newBatch({
          loc: to,
          variantId: row.variant_id,
          qty: take,
          batchNo: part.batch_no,
          expiry: part.expiry_date,
          unitCost: part.unit_cost,
          supplier: null,
        });
        stmts.push(
          batch.stmt,
          ...ledger.applyStock({
            loc: to,
            variantId: row.variant_id,
            delta: take,
            kind: 'transfer_in',
            ref: ref(transfer),
            batchId: batch.id,
            unitCost: part.unit_cost,
            note: `From ${transfer.number}`,
            by: who,
          }),
        );
      }
    } else
      stmts.push(
        ...ledger.applyStock({
          loc: to,
          variantId: row.variant_id,
          delta: query,
          kind: 'transfer_in',
          ref: ref(transfer),
          note: `From ${transfer.number}`,
          by: who,
        }),
      );
  }
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
  stmts.push(
    [
      'UPDATE stock_transfers SET status = ?, updated_at = ? WHERE id = ?',
      ['received', nowIso(), id],
    ],
    event(
      id,
      'received',
      short ? `${short} unit${short === 1 ? '' : 's'} short.${note ? ` ${note}` : ''}` : note,
      who,
    ),
  );
  await db.batch(stmts);
  return { transfer: await get(db, actor, id) };
}
export const openCount = async (db, actor) => {
  const where = [];
  const params = [];
  if (!isAdmin(actor)) {
    where.push('((from_type = ? AND from_id = ?) OR (to_type = ? AND to_id = ?))');
    params.push(actor.loc.type, actor.loc.id, actor.loc.type, actor.loc.id);
  }
  const currentWhere = where.length ? `AND ${where.join(' AND ')}` : '';
  return Number(
    (
      await db.first(
        `SELECT COUNT(*) AS n FROM stock_transfers WHERE status IN ('requested', 'approved', 'dispatched') ${currentWhere}`,
        params,
      )
    )?.n || 0,
  );
};
export { useLocation };
