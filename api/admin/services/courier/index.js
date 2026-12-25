// Couriers: which ones the admin has set up, booking a parcel, following it, and what its progress does to the order
// (shipped, delivered, paid in cash, or on its way back). One door for the routes; the three couriers' own calls are in adapters.js.
import { badRequest, conflict, notFound } from '../../../shared/lib/http.js';
import { newId, nowIso } from '../../../shared/lib/ids.js';
import * as orders from '../../../shared/repos/orderRepo.js';
import * as settingsRepo from '../../../shared/repos/settingsRepo.js';
import { changeStatus } from '../../../shared/services/orders/index.js';
import { parseTracking } from '../../../shared/services/orders/tracking.js';
import { samePhone } from '../../../shared/services/orders/track.js';
import { assertPaidToShip, markPaidStatement } from '../../../shared/services/orders/payment.js';
import { ADAPTERS, CourierError, mock } from './adapters.js';
import { COURIERS, FINAL, normalize } from '../../../shared/services/courier/rules.js';
import { getIntegrations, requireCouriers } from '../../../shared/services/store/integrations.js';

export { COURIERS, COURIER_IDS, LABEL, STATES } from '../../../shared/services/courier/rules.js';

const CARRIER_NAME = { postex: 'PostEx', tcs: 'TCS', leopards: 'Leopards Courier' }; // as in shipping.js, so the tracking link is right
const json = (text) => {
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
};
const def = (id) => {
  const courier = COURIERS[id];
  if (!courier) throw notFound('Unknown courier');
  return courier;
};

async function cfgGate(db, id) {
  await requireCouriers(db);
  if (!(await getIntegrations(db)).allowed.includes(id))
    throw badRequest(`${def(id).name} is not part of this store's plan.`);
}

// ---- the accounts ----------------------------------------------------------------------------------------------------------------
const rows = (db) => db.all('SELECT * FROM store_couriers').catch(() => []);

// What the admin screen needs: never the secret values, only whether they are set.
export async function accounts(db) {
  const [by0, inte] = await Promise.all([rows(db), getIntegrations(db)]);
  const by = new Map(by0.map((item) => [item.courier, item]));
  if (!inte.couriers) return [];
  return inte.allowed.map((id) => {
    const courier = COURIERS[id];
    const result = by.get(id);
    const creds = json(result?.credentials);
    const set = json(result?.settings);
    return {
      id,
      name: courier.name,
      blurb: courier.blurb,
      modes: courier.modes,
      enabled: !!Number(result?.enabled),
      mode: courier.modes.includes(result?.mode) ? result.mode : 'mock',
      is_default: !!Number(result?.is_default),
      fields: courier.fields.map((field) => ({
        ...field,
        set: !!creds[field.key],
        value: field.secret ? undefined : creds[field.key] || '',
      })),
      settings: courier.settings.map((setting) => ({ ...setting, value: set[setting.key] || '' })),
      ready: courier.fields.every((field) => !!creds[field.key]),
    };
  });
}

// The couriers an order can be booked with (no secrets at all).
export async function available(db) {
  return (await accounts(db)) // nothing when the store books parcels by hand
    .filter((item) => item.enabled)
    .map(({ id, name, mode, is_default }) => ({ id, name, mode, is_default }));
}

export async function saveAccount(db, id, body = {}) {
  const currentDef = def(id);
  await cfgGate(db, id);
  const cur = (await rows(db)).find((item) => item.courier === id);
  const creds = json(cur?.credentials);
  for (const field of currentDef.fields) {
    const credential = body.credentials?.[field.key];
    if (typeof credential !== 'string') continue;
    const text = credential.trim().slice(0, 200);
    if (text || !field.secret) creds[field.key] = text; // an empty secret box means "keep what is saved"
  }
  const settings = json(cur?.settings);
  for (const setting of currentDef.settings) {
    const currentSetting = body.settings?.[setting.key];
    if (typeof currentSetting === 'string')
      settings[setting.key] = currentSetting.trim().slice(0, 250);
  }
  const mode = body.mode === undefined ? cur?.mode || 'mock' : body.mode;
  if (!currentDef.modes.includes(mode)) throw badRequest('Choose one of the modes shown');
  const enabled = body.enabled === undefined ? !!Number(cur?.enabled) : !!body.enabled;
  if (enabled && mode !== 'mock') {
    const missing = currentDef.fields
      .filter((field) => !creds[field.key])
      .map((field) => field.label);
    if (missing.length)
      throw badRequest(`Fill in ${missing.join(', ')} before turning ${currentDef.name} on.`);
  }
  const now = nowIso();
  await db.run(
    `INSERT INTO store_couriers (courier, enabled, mode, credentials, settings, is_default, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT (courier) DO UPDATE SET enabled = excluded.enabled, mode = excluded.mode, credentials = excluded.credentials, settings = excluded.settings, updated_at = excluded.updated_at`,
    [id, enabled ? 1 : 0, mode, JSON.stringify(creds), JSON.stringify(settings), now],
  );
  // exactly one default among the enabled ones
  const all = (await rows(db)).filter((item) => Number(item.enabled));
  let pick = body.is_default ? id : all.find((item) => Number(item.is_default))?.courier;
  if (!all.some((item) => item.courier === pick)) pick = all[0]?.courier || null;
  await db.run('UPDATE store_couriers SET is_default = 0');
  if (pick) await db.run('UPDATE store_couriers SET is_default = 1 WHERE courier = ?', [pick]);
  return accounts(db);
}

async function cfgOf(db, id) {
  await cfgGate(db, id);
  const result = (await rows(db)).find((item) => item.courier === id);
  if (!result) throw badRequest(`${def(id).name} is not set up yet.`);
  return {
    mode: result.mode,
    creds: json(result.credentials),
    settings: json(result.settings),
    enabled: !!Number(result.enabled),
  };
}
const adapterFor = (cfg, id) => (cfg.mode === 'mock' ? mock : ADAPTERS[id]);
const wrap = (error) => (error instanceof CourierError ? badRequest(error.message) : error);

export async function testConnection(db, id) {
  const cfg = await cfgOf(db, id);
  if (cfg.mode === 'mock')
    return { ok: true, message: 'Practice mode: nothing is sent to the courier.' };
  try {
    await ADAPTERS[id].ping(cfg);
  } catch (error) {
    throw wrap(error);
  }
  return { ok: true, message: `${def(id).name} accepted the login.` };
}

export async function cities(db, id) {
  const cfg = await cfgOf(db, id);
  try {
    return await adapterFor(cfg, id).cities(cfg);
  } catch (error) {
    throw wrap(error);
  }
}

// ---- shipments -------------------------------------------------------------------------------------------------------------------
const shipRows = async (db, orderIds) => {
  if (!orderIds.length) return [];
  const query = orderIds.map(() => '?').join(',');
  const list = await db.all(
    `SELECT * FROM order_shipments WHERE order_id IN (${query}) ORDER BY booked_at`,
    orderIds,
  );
  if (!list.length) return [];
  const ev = await db.all(
    `SELECT shipment_id, status, raw_status, at FROM order_shipment_events WHERE shipment_id IN (${list.map(() => '?').join(',')}) ORDER BY at`,
    list.map((item) => item.id),
  );
  return list.map((item) => ({
    ...shape(item),
    events: ev
      .filter((entry) => entry.shipment_id === item.id)
      .map(({ shipment_id, ...error }) => error),
  }));
};
const shape = (text) => ({ ...text, courier_name: COURIERS[text.courier]?.name || text.courier });
export const forOrders = shipRows;
export const active = (list) =>
  list.find((item) => item.status !== 'cancelled' && item.rto_state !== 'received');

const addEvent = (id, status, raw, at) => [
  'INSERT INTO order_shipment_events (id, shipment_id, status, raw_status, at) VALUES (?, ?, ?, ?, ?)',
  [newId(), id, status, String(raw || '').slice(0, 200), at],
];

// Customers who sent parcels back before: a hint for the admin before they book another cash-on-delivery parcel.
export async function rtoCount(db, phone) {
  const list = await db
    .all(
      `SELECT o.phone FROM order_shipments s JOIN orders o ON o.id = s.order_id WHERE s.rto_state IN ('back_at_courier', 'received') LIMIT 2000`,
    )
    .catch(() => []);
  return list.filter((item) => samePhone(item.phone, phone)).length;
}

export async function book(db, orderId, body = {}) {
  const order = await orders.findById(db, orderId);
  if (!order) throw notFound('Order not found');
  if (order.fulfilment?.method === 'walkin')
    throw badRequest('This is a counter sale. It has nothing to ship.');
  if (!['pending', 'confirmed', 'shipped'].includes(order.status))
    throw badRequest('Only an order that is waiting to be sent can be booked with a courier.');
  if (order.rx && order.rx.status !== 'approved')
    throw badRequest('Wait for the pharmacist to approve the prescription first.');
  const current = active(await shipRows(db, [orderId]));
  if (current)
    throw conflict(
      `This order is already booked with ${current.courier_name} (${current.tracking_number}).`,
    );
  await assertPaidToShip(db, order);

  const id = String(body.courier || '');
  def(id);
  const cfg = await cfgOf(db, id);
  if (!cfg.enabled) throw badRequest(`${def(id).name} is turned off. Turn it on in Couriers.`);
  const site = await settingsRepo.getAll(db);
  const paid = !!(await db.first('SELECT order_id FROM order_payments WHERE order_id = ?', [
    orderId,
  ]));
  const cod = order.payment_method === 'cod' && !paid ? Number(order.total) || 0 : 0;
  const pieces = Math.max(
    1,
    order.items.reduce((total, item) => total + item.qty, 0),
  );
  const grams = Math.max(
    1,
    Math.min(
      100000,
      Number(body.grams) || Number(cfg.settings.default_grams) || 500 * Math.min(pieces, 10),
    ),
  );
  const parcel = {
    reference: order.order_number,
    name: order.customer_name,
    phone: order.phone,
    email: order.email,
    address: order.address,
    city: order.city,
    cod,
    pieces,
    grams,
    summary: order.items.map((item) => `${item.qty} x ${item.name}`).join(', '),
    note: String(body.note || order.notes || '').slice(0, 200),
    sender: {
      name: cfg.settings.sender_name || site.store_name || 'Shop',
      phone: cfg.settings.sender_phone || site.whatsapp || '',
      email: '',
      address: cfg.settings.sender_address || '',
    },
  };
  let res;
  try {
    res = await adapterFor(cfg, id).book(cfg, parcel);
  } catch (error) {
    throw wrap(error);
  }
  const now = nowIso();
  const sid = newId();
  await db.batch([
    [
      `INSERT INTO order_shipments (id, order_id, courier, mode, tracking_number, status, raw_status, cod_amount, cod_status, label_url, weight_grams, pieces, booked_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'booked', 'Booked', ?, ?, ?, ?, ?, ?, ?)`,
      [
        sid,
        orderId,
        id,
        cfg.mode,
        res.tracking,
        cod,
        cod ? 'pending' : 'none',
        res.label || '',
        grams,
        pieces,
        now,
        now,
      ],
    ],
    addEvent(sid, 'booked', 'Booked', now),
  ]);
  const tracking = { carrier: CARRIER_NAME[id], number: res.tracking };
  if (order.status === 'shipped')
    await db.batch([orders.saveTrackingStatement(orderId, parseTracking(tracking), now)]);
  else await changeStatus(db, orderId, 'shipped', tracking);
  return {
    order: await orders.findById(db, orderId),
    shipment: (await shipRows(db, [orderId])).find((item) => item.id === sid),
  };
}

export async function cancelShipment(db, shipmentId) {
  const row = await db.first('SELECT * FROM order_shipments WHERE id = ?', [shipmentId]);
  if (!row) throw notFound('Booking not found');
  if (['delivered', 'cancelled', 'returned'].includes(row.status) || row.rto_state !== 'none')
    throw badRequest('This parcel can no longer be cancelled.');
  if (['out_for_delivery', 'in_transit', 'picked_up'].includes(row.status) && row.mode !== 'mock')
    throw badRequest(
      'The courier already has this parcel. Ask the courier to stop it, then it will show as returned.',
    );
  const cfg = await cfgOf(db, row.courier);
  try {
    await adapterFor({ ...cfg, mode: row.mode }, row.courier).cancel(
      { ...cfg, mode: row.mode },
      row.tracking_number,
    );
  } catch (error) {
    throw wrap(error);
  }
  const now = nowIso();
  await db.batch([
    [
      `UPDATE order_shipments SET status = 'cancelled', raw_status = 'Cancelled', cod_status = CASE WHEN cod_amount > 0 THEN 'not_collected' ELSE cod_status END, updated_at = ? WHERE id = ?`,
      [now, shipmentId],
    ],
    addEvent(shipmentId, 'cancelled', 'Cancelled by the shop', now),
    ['DELETE FROM order_tracking WHERE order_id = ?', [row.order_id]],
    [
      'UPDATE orders SET status = ? WHERE id = ? AND status = ?',
      ['confirmed', row.order_id, 'shipped'],
    ],
    orders.eventStatement(row.order_id, 'confirmed', now),
  ]);
  return { order: await orders.findById(db, row.order_id) };
}

// What a new courier status does to the order. `notify(order)` is called when the order's own status changed.
async function applyUpdate(db, cur, raw, { at = nowIso(), notify } = {}) {
  const status = normalize(raw);
  if (cur.status === status && cur.raw_status === raw) return cur;
  if (FINAL.includes(cur.status) && cur.status !== 'returned') return cur; // delivered and cancelled are final
  const sets = ['status = ?', 'raw_status = ?', 'updated_at = ?'];
  const args = [status, raw, at];
  const stmts = [];
  if (status === 'delivery_failed') {
    sets.push('attempts = attempts + 1', 'fail_reason = ?');
    args.push(String(raw).slice(0, 200));
  }
  let orderStatus = null;
  if (status === 'delivered') {
    sets.push('delivered_at = ?');
    args.push(at);
    if (cur.cod_amount > 0) {
      sets.push("cod_status = 'collected'");
      stmts.push(
        markPaidStatement(cur.order_id, {
          via: 'cod',
          amount: cur.cod_amount,
          note: `Collected by ${COURIERS[cur.courier]?.name}`,
          at,
        }),
      );
    }
    orderStatus = 'delivered';
  } else if (status === 'returning') {
    sets.push("rto_state = 'coming_back'");
    if (cur.cod_amount > 0) sets.push("cod_status = 'not_collected'");
  } else if (status === 'returned') {
    sets.push("rto_state = 'back_at_courier'", 'returned_at = ?');
    args.push(at);
    if (cur.cod_amount > 0) sets.push("cod_status = 'not_collected'");
  }
  await db.batch([
    [`UPDATE order_shipments SET ${sets.join(', ')} WHERE id = ?`, [...args, cur.id]],
    addEvent(cur.id, status, raw, at),
    ...stmts,
  ]);
  if (orderStatus) {
    const byId = await orders.findById(db, cur.order_id);
    if (byId && byId.status === 'shipped') {
      const next = await changeStatus(db, cur.order_id, orderStatus);
      notify?.(next);
    }
  }
  return { ...cur, status, raw_status: raw };
}

// Asks the courier for news about parcels that are still moving. `max` keeps one visit to the admin quick.
export async function sync(db, { max = 15, minAgeMs = 5 * 60 * 1000, notify, force = false } = {}) {
  const cutoff = new Date(Date.now() - minAgeMs).toISOString();
  const open = await db.all(
    `SELECT * FROM order_shipments WHERE status NOT IN ('delivered', 'cancelled') AND rto_state != 'received' AND mode != 'mock' AND (synced_at IS NULL OR synced_at < ?) ORDER BY COALESCE(synced_at, booked_at) LIMIT ?`,
    [force ? '9999' : cutoff, max],
  );
  let changed = 0;
  let failed = 0;
  for (const item of open) {
    try {
      const cfg = await cfgOf(db, item.courier);
      const track = await adapterFor({ ...cfg, mode: item.mode }, item.courier).track(
        { ...cfg, mode: item.mode },
        item.tracking_number,
        item,
      );
      await db.run('UPDATE order_shipments SET synced_at = ? WHERE id = ?', [nowIso(), item.id]);
      // replay the courier's history we have not seen yet, oldest first, so every step shows on the order
      const seen = new Set(
        (
          await db.all('SELECT raw_status FROM order_shipment_events WHERE shipment_id = ?', [
            item.id,
          ])
        ).map((entry) => entry.raw_status),
      );
      let cur = item;
      for (const entry of track.history.filter(
        (element) => element.raw && !seen.has(element.raw),
      )) {
        cur = await applyUpdate(db, cur, entry.raw, { at: toIso(entry.at), notify });
        changed += 1;
      }
      if (track.raw && track.raw !== cur.raw_status && !seen.has(track.raw)) {
        await applyUpdate(db, cur, track.raw, { notify });
        changed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  return { checked: open.length, changed, failed };
}
const toIso = (value) => {
  const text = value ? Date.parse(value) : NaN;
  return Number.isNaN(text) ? nowIso() : new Date(text).toISOString();
};

// Practice mode only: the admin moves a practice parcel to the next step (or a chosen one) to see what happens.
export async function advance(db, shipmentId, raw, { notify } = {}) {
  const row = await db.first('SELECT * FROM order_shipments WHERE id = ?', [shipmentId]);
  if (!row) throw notFound('Booking not found');
  if (row.mode !== 'mock') throw badRequest('Only practice bookings can be moved by hand.');
  const text = String(raw || '')
    .trim()
    .slice(0, 100);
  if (!text) throw badRequest('Choose a status');
  await applyUpdate(db, row, text, { notify });
  return { order: await orders.findById(db, row.order_id) };
}

// The parcel is back in the shop's hands: stock returns, the order is closed as cancelled (a cash order was never paid, so nothing to refund).
export async function receiveReturn(db, shipmentId, { notify } = {}) {
  const row = await db.first('SELECT * FROM order_shipments WHERE id = ?', [shipmentId]);
  if (!row) throw notFound('Booking not found');
  if (!['coming_back', 'back_at_courier'].includes(row.rto_state))
    throw badRequest('This parcel is not marked as coming back.');
  const now = nowIso();
  const byId = await orders.findById(db, row.order_id);
  let next = byId;
  if (byId && byId.status !== 'cancelled' && byId.status !== 'returned')
    next = await changeStatus(db, row.order_id, 'cancelled');
  await db.batch([
    [
      "UPDATE order_shipments SET rto_state = 'received', returned_at = COALESCE(returned_at, ?), updated_at = ? WHERE id = ?",
      [now, now, shipmentId],
    ],
    addEvent(shipmentId, row.status, 'Parcel received back, stock returned', now),
  ]);
  if (next && byId && next.status !== byId.status) notify?.(next);
  return { order: await orders.findById(db, row.order_id) };
}

// ---- lists for the admin ---------------------------------------------------------------------------------------------------------
export async function list(
  db,
  { view = 'all', courier = '', q: query = '', page = 1, limit = 20 } = {},
) {
  const problems = [];
  const value = [];
  if (courier) (problems.push('s.courier = ?'), value.push(courier));
  if (query) {
    problems.push(
      '(UPPER(o.order_number) LIKE ? OR s.tracking_number LIKE ? OR LOWER(o.customer_name) LIKE ?)',
    );
    value.push(`%${query.toUpperCase()}%`, `%${query}%`, `%${query.toLowerCase()}%`);
  }
  if (view === 'active')
    problems.push(
      "s.status NOT IN ('delivered', 'cancelled', 'returned') AND s.rto_state = 'none'",
    );
  if (view === 'failed') problems.push("s.status = 'delivery_failed' AND s.rto_state = 'none'");
  if (view === 'returns') problems.push("s.rto_state IN ('coming_back', 'back_at_courier')");
  if (view === 'delivered') problems.push("s.status = 'delivered'");
  const where = problems.length ? `WHERE ${problems.join(' AND ')}` : '';
  const from = `FROM order_shipments s JOIN orders o ON o.id = s.order_id ${where}`;
  const [{ n: number }, items] = await Promise.all([
    db.first(`SELECT COUNT(*) AS n ${from}`, value),
    db.all(
      `SELECT s.*, o.order_number, o.customer_name, o.phone, o.city, o.total ${from} ORDER BY s.booked_at DESC LIMIT ? OFFSET ?`,
      [...value, limit, (page - 1) * limit],
    ),
  ]);
  return { items: items.map(shape), total: Number(number) || 0, page, limit };
}

export async function counts(db) {
  const result = await db
    .first(
      `SELECT
      COALESCE(SUM(CASE WHEN status NOT IN ('delivered', 'cancelled', 'returned') AND rto_state = 'none' THEN 1 ELSE 0 END), 0) AS active,
      COALESCE(SUM(CASE WHEN status = 'delivery_failed' AND rto_state = 'none' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN rto_state IN ('coming_back', 'back_at_courier') THEN 1 ELSE 0 END), 0) AS returns,
      COALESCE(SUM(CASE WHEN cod_status = 'collected' THEN 1 ELSE 0 END), 0) AS cod_waiting
     FROM order_shipments`,
    )
    .catch(() => null);
  return Object.fromEntries(
    Object.entries(result || {}).map(([key, value]) => [key, Number(value) || 0]),
  );
}

// Cash the couriers collected at doors and have not paid out yet, per courier.
export async function codCash(db) {
  const per = await db.all(
    `SELECT courier, COUNT(*) AS parcels, SUM(cod_amount) AS amount FROM order_shipments WHERE cod_status = 'collected' GROUP BY courier`,
  );
  const items = await db.all(
    `SELECT s.id, s.courier, s.tracking_number, s.cod_amount, s.delivered_at, o.order_number, o.customer_name
     FROM order_shipments s JOIN orders o ON o.id = s.order_id WHERE s.cod_status = 'collected' ORDER BY s.delivered_at LIMIT 200`,
  );
  const settled = await db.first(
    `SELECT COUNT(*) AS n, COALESCE(SUM(cod_amount), 0) AS amount FROM order_shipments WHERE cod_status = 'settled'`,
  );
  return {
    per: per.map((item) => ({
      courier: item.courier,
      name: COURIERS[item.courier]?.name,
      parcels: Number(item.parcels),
      amount: Number(item.amount) || 0,
    })),
    items: items.map(shape),
    settled: { parcels: Number(settled?.n) || 0, amount: Number(settled?.amount) || 0 },
  };
}

// The courier paid the shop for these parcels.
export async function settle(db, ids) {
  const list = (Array.isArray(ids) ? ids : []).map(String).slice(0, 200);
  if (!list.length) throw badRequest('Choose the parcels the courier has paid for');
  const now = nowIso();
  const query = list.map(() => '?').join(',');
  const result = await db.run(
    `UPDATE order_shipments SET cod_status = 'settled', settled_at = ?, updated_at = ? WHERE cod_status = 'collected' AND id IN (${query})`,
    [now, now, ...list],
  );
  return { settled: result.changes };
}
