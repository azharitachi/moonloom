// Branches: which physical store handles an order, and how much stock each one has.
// Everything here is OFF unless the service owner turns it on for the store (table store_fulfilment, read-only for the app).
// An online-only store never reaches any of this: getMode() says "off" and the checkout works exactly as before.
import { badRequest, conflict, HttpError, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import { parseExtra } from '../../lib/options.js';
import * as subscription from '../store/subscription.js';
import {
  movementStmt,
  trackingOn,
  allocateForOrder,
  restoreForOrder,
  byOf,
} from '../stock/ledger.js';

export const METHODS = ['delivery', 'pickup'];
const inList = (length) => Array(length).fill('?').join(',');

export async function getMode(db) {
  let row = null;
  try {
    row = await db.first(
      'SELECT branches_enabled, max_branches FROM store_fulfilment WHERE id = 1',
    );
  } catch {
    /* table not created yet: online only */
  }
  return { enabled: !!Number(row?.branches_enabled), max: Number(row?.max_branches) || 0 };
}
export async function requireEnabled(db) {
  if (!(await getMode(db)).enabled) throw notFound('Branches are not turned on for this store.');
}

// ---- distance -------------------------------------------------------------------------------------------------------
function distanceKm(aLat, aLng, bLat, bLng) {
  const rad = (data) => (data * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const item =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(item)));
}
const round1 = (number) => Math.round(number * 10) / 10;

// ---- reading branches -------------------------------------------------------------------------------------------------
// What a shopper may see about a branch.
export const publicBranch = (value) => ({
  id: value.id,
  name: value.name,
  address: value.address,
  city: value.city,
  phone: value.phone || '',
  hours: value.hours || '',
  lat: value.lat,
  lng: value.lng,
  delivers: !!value.delivers,
  pickup: !!value.pickup,
  radius_km: Number(value.radius_km) || 0,
  delivery_fee: value.delivery_fee == null ? null : Number(value.delivery_fee),
});
const listActive = (db) =>
  db.all('SELECT * FROM branches WHERE is_active = 1 ORDER BY sort_order, name');
export const listAll = (db) => db.all('SELECT * FROM branches ORDER BY sort_order, name');
export const findBranch = (db, id) => db.first('SELECT * FROM branches WHERE id = ?', [id]);

// ---- which branches could serve this cart -------------------------------------------------------------------------------
const mergeLines = (lines) => {
  const lookup = new Map();
  for (const line of lines)
    lookup.set(line.variantId, (lookup.get(line.variantId) || 0) + Number(line.qty || 0));
  return lookup;
};
const validLoc = (loc) =>
  loc &&
  Number.isFinite(Number(loc.lat)) &&
  Number.isFinite(Number(loc.lng)) &&
  Math.abs(loc.lat) <= 90 &&
  Math.abs(loc.lng) <= 180 &&
  loc.lat !== null &&
  loc.lng !== null;

// For the checkout page and for placing the order, so what the shopper sees is what the server decides.
//   branches: every active branch with its distance (when a location is given) and whether it has everything in the cart
//   delivery: the branch that would deliver (nearest that delivers to this place and has everything), or null with the reason
export async function options(db, lines, loc) {
  const want = mergeLines(lines);
  const branches = await listActive(db);
  const ids = [...want.keys()];
  const have = new Map(); // branch -> variant -> stock
  if (ids.length && branches.length) {
    for (const item of await db.all(
      `SELECT branch_id, variant_id, stock FROM branch_stock WHERE variant_id IN (${inList(ids.length)})`,
      ids,
    )) {
      if (!have.has(item.branch_id)) have.set(item.branch_id, new Map());
      have.get(item.branch_id).set(item.variant_id, Number(item.stock));
    }
  }
  const located = validLoc(loc);
  const list = branches.map((branch) => {
    const stock = have.get(branch.id) || new Map();
    const missing = ids.filter((id) => (stock.get(id) || 0) < want.get(id));
    const km = located
      ? round1(distanceKm(Number(loc.lat), Number(loc.lng), branch.lat, branch.lng))
      : null;
    const inRange = located && (!Number(branch.radius_km) || km <= Number(branch.radius_km));
    return {
      ...publicBranch(branch),
      distance_km: km,
      has_all: !missing.length,
      missing: missing.length,
      can_pickup: !!branch.pickup && !missing.length,
      in_range: !!(branch.delivers && inRange),
      can_deliver: !!(branch.delivers && inRange && !missing.length),
    };
  });
  if (located) list.sort((left, right) => left.distance_km - right.distance_km);
  const best = list.find((item) => item.can_deliver);
  let reason = '';
  if (!best) {
    if (!located) reason = 'Share your location or drop a pin so we can find the nearest branch.';
    else if (!list.some((item) => item.in_range))
      reason =
        'Sorry, none of our branches delivers to this place yet. You can pick up from a branch instead.';
    else
      reason =
        'The branches near you do not have everything in your cart right now. Try fewer items, or pick up from a branch that has them.';
  }
  return {
    branches: list,
    delivery: best
      ? {
          branch_id: best.id,
          name: best.name,
          distance_km: best.distance_km,
          fee: best.delivery_fee,
        }
      : null,
    delivery_reason: reason,
  };
}

// The decision for an order: { method, branch, distance_km, fee, lat, lng }. Throws a sentence the shopper can act on.
export async function resolve(db, input, lines) {
  const currentInput = input || {};
  if (!METHODS.includes(currentInput.method)) throw badRequest('Choose delivery or pickup.');
  const currentOptions = await options(
    db,
    lines,
    currentInput.method === 'delivery' ? currentInput : null,
  );
  if (currentInput.method === 'delivery') {
    if (!currentOptions.delivery) throw badRequest(currentOptions.delivery_reason);
    const branch = await findBranch(db, currentOptions.delivery.branch_id);
    return {
      method: 'delivery',
      branch,
      distance_km: currentOptions.delivery.distance_km,
      fee: branch.delivery_fee == null ? null : Number(branch.delivery_fee),
      lat: Number(currentInput.lat),
      lng: Number(currentInput.lng),
    };
  }
  const pick = currentOptions.branches.find((branch) => branch.id === currentInput.branchId);
  if (!pick) throw badRequest('Choose the branch where you will pick up.');
  if (!pick.pickup) throw badRequest(`${pick.name} does not offer pickup.`);
  if (!pick.has_all)
    throw badRequest(
      `${pick.name} does not have everything in your cart right now. Choose another branch.`,
    );
  return {
    method: 'pickup',
    branch: await findBranch(db, pick.id),
    distance_km: null,
    fee: 0,
    lat: null,
    lng: null,
  };
}

// The delivery fee for this decision (pickup is free; a branch may have its own fee; free-over still applies).
export function feeFor(decision, subtotalAfterDiscount, settings, baseShipping) {
  if (decision.method === 'pickup') return 0;
  if (decision.fee == null) return baseShipping;
  const freeOver = Number(settings.free_shipping_over) || 0;
  return freeOver > 0 && subtotalAfterDiscount >= freeOver ? 0 : decision.fee;
}

// ---- writing: the order's branch and its stock --------------------------------------------------------------------------
export const orderRowStatement = (orderId, data) => [
  `INSERT INTO order_fulfilment (order_id, method, branch_id, branch_name, branch_phone, branch_address, distance_km, lat, lng, assigned_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [
    orderId,
    data.method,
    data.branch.id,
    data.branch.name,
    data.branch.phone || null,
    `${data.branch.address}${data.branch.city ? `, ${data.branch.city}` : ''}`,
    data.distance_km,
    data.lat,
    data.lng,
    nowIso(),
  ],
];
// qty > 0 takes stock out of the branch, qty < 0 puts it back (the shop-wide total is handled by the caller)
// ctx ({ kind, ref, by }) adds the ledger row of each change.
export const branchStockStatements = (branchId, items, sign = 1, ctx = null) =>
  branchId
    ? items.flatMap((item) => [
        [
          'UPDATE branch_stock SET stock = stock - ? WHERE branch_id = ? AND variant_id = ?',
          [sign * item.qty, branchId, item.variant_id],
        ],
        ...(ctx
          ? [
              movementStmt({
                loc: { type: 'branch', id: branchId },
                variantId: item.variant_id,
                delta: -sign * item.qty,
                kind: ctx.kind,
                ref: ctx.ref,
                note: ctx.note,
                by: ctx.by,
              }),
            ]
          : []),
      ])
    : [];
// The total shown in the shop = what the active branches hold.
export const recomputeSql = (where = '') =>
  `UPDATE product_variants SET stock = (SELECT COALESCE(SUM(s.stock), 0) FROM branch_stock s JOIN branches b ON b.id = s.branch_id WHERE s.variant_id = product_variants.id AND b.is_active = 1)${where}`;

// ---- branches: create, change, remove (admin) -----------------------------------------------------------------------------
const NUM = (value, name, { min, max }) => {
  const number = Number(value);
  if (
    value === '' ||
    value === null ||
    value === undefined ||
    !Number.isFinite(number) ||
    number < min ||
    number > max
  )
    throw badRequest(`${name} must be a number between ${min} and ${max}`);
  return number;
};
const str = (text, name, { max, required = true }) => {
  const content = typeof text === 'string' ? text.trim() : '';
  if (!content && required) throw badRequest(`${name} is required`);
  if (content.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return content;
};
export function parseBranch(value = {}) {
  const email = str(value.email, 'Email', { max: 120, required: false });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw badRequest('The branch email does not look right');
  const phone = str(value.phone, 'Phone', { max: 30, required: false });
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone))
    throw badRequest('The branch phone does not look right');
  const delivers = value.delivers === undefined ? 1 : value.delivers ? 1 : 0;
  const pickup = value.pickup === undefined ? 1 : value.pickup ? 1 : 0;
  if (!delivers && !pickup)
    throw badRequest(
      'A branch must offer delivery, pickup, or both. To switch it off completely, make it inactive.',
    );
  const fee =
    value.delivery_fee === null || value.delivery_fee === '' || value.delivery_fee === undefined
      ? null
      : Math.round(NUM(value.delivery_fee, 'Delivery fee', { min: 0, max: 1000000 }));
  return {
    name: str(value.name, 'Name', { max: 80 }),
    address: str(value.address, 'Address', { max: 300 }),
    city: str(value.city, 'City', { max: 80, required: false }),
    phone,
    email,
    hours: str(value.hours, 'Opening hours', { max: 200, required: false }),
    lat: NUM(value.lat, 'Latitude', { min: -90, max: 90 }),
    lng: NUM(value.lng, 'Longitude', { min: -180, max: 180 }),
    delivers,
    pickup,
    radius_km: NUM(value.radius_km ?? 0, 'Delivery radius', { min: 0, max: 5000 }),
    delivery_fee: fee,
    is_active: value.is_active === undefined ? 1 : value.is_active ? 1 : 0,
  };
}

const limitError = (max, text) => {
  const item = text?.support?.email || text?.support?.phone || text?.support?.whatsapp || '';
  return new HttpError(
    403,
    `Your plan allows up to ${max} branches. Ask ${text?.support?.name || 'us'}${item ? ` (${item})` : ''} to raise the limit.`,
    { code: 'limit_reached', kind: 'branches', limit: max },
  );
};
export async function snapshot(db) {
  const mode = await getMode(db);
  const used = Number((await db.first('SELECT COUNT(*) AS n FROM branches'))?.n || 0);
  return { enabled: mode.enabled, limit: mode.max, used };
}

// takeStock: the first branch of a store that already has products can start with the stock the shop has now.
export async function createBranch(db, input, { takeStock = false } = {}) {
  const branch = parseBranch(input);
  const mode = await getMode(db);
  const used = Number((await db.first('SELECT COUNT(*) AS n FROM branches'))?.n || 0);
  if (mode.max && used >= mode.max) throw limitError(mode.max, await subscription.status(db));
  const id = newId();
  const order =
    Number((await db.first('SELECT COALESCE(MAX(sort_order), 0) AS m FROM branches'))?.m || 0) + 1;
  const statements = [
    [
      `INSERT INTO branches (id, name, address, city, phone, email, hours, lat, lng, delivers, pickup, radius_km, delivery_fee, is_active, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        branch.name,
        branch.address,
        branch.city,
        branch.phone || null,
        branch.email || null,
        branch.hours || null,
        branch.lat,
        branch.lng,
        branch.delivers,
        branch.pickup,
        branch.radius_km,
        branch.delivery_fee,
        branch.is_active,
        order,
        nowIso(),
      ],
    ],
  ];
  if (takeStock && used === 0)
    statements.push([
      `INSERT INTO branch_stock (branch_id, variant_id, stock) SELECT ?, id, stock FROM product_variants`,
      [id],
    ]);
  // The shop-wide number is what the active branches hold. A new branch that starts empty must not leave the old catalogue
  // numbers on the shelf (a product typed in with 100 would keep saying 100 while no branch has any).
  statements.push([recomputeSql(), []]);
  await db.batch(statements);
  // two requests at the same moment could both pass the check: take the newest back out
  if (
    mode.max &&
    Number((await db.first('SELECT COUNT(*) AS n FROM branches'))?.n || 0) > mode.max
  ) {
    await db.run('DELETE FROM branches WHERE id = ?', [id]);
    throw limitError(mode.max, await subscription.status(db));
  }
  return findBranch(db, id);
}

export async function updateBranch(db, id, input) {
  const old = await findBranch(db, id);
  if (!old) throw notFound('Branch not found');
  const branch = parseBranch({ ...old, ...input });
  await db.batch([
    [
      `UPDATE branches SET name = ?, address = ?, city = ?, phone = ?, email = ?, hours = ?, lat = ?, lng = ?, delivers = ?, pickup = ?, radius_km = ?, delivery_fee = ?, is_active = ? WHERE id = ?`,
      [
        branch.name,
        branch.address,
        branch.city,
        branch.phone || null,
        branch.email || null,
        branch.hours || null,
        branch.lat,
        branch.lng,
        branch.delivers,
        branch.pickup,
        branch.radius_km,
        branch.delivery_fee,
        branch.is_active,
        id,
      ],
    ],
    [recomputeSql(), []], // a branch switched on or off changes what the shop can sell
  ]);
  return findBranch(db, id);
}

const OPEN = "('pending', 'confirmed', 'shipped')";
const openOrderCount = async (db, id) =>
  Number(
    (
      await db.first(
        `SELECT COUNT(*) AS n FROM order_fulfilment f JOIN orders o ON o.id = f.order_id WHERE f.branch_id = ? AND o.status IN ${OPEN}`,
        [id],
      )
    )?.n || 0,
  );

export async function deleteBranch(db, id) {
  if (!(await findBranch(db, id))) throw notFound('Branch not found');
  const open = await openOrderCount(db, id);
  if (open)
    throw conflict(
      `This branch still has ${open} open order${open === 1 ? '' : 's'}. Finish or move them first, or make the branch inactive instead.`,
    );
  if (
    await db
      .first('SELECT id FROM pos_shifts WHERE branch_id = ? AND closed_at IS NULL', [id])
      .catch(() => null)
  )
    throw conflict(
      'A cashier has a shift open at this branch. Close it first (Admin → POS → Shifts).',
    );
  const staff = [
    ...(await db.all('SELECT user_id FROM branch_staff WHERE branch_id = ?', [id])),
    ...(await db.all('SELECT user_id FROM pos_cashiers WHERE branch_id = ?', [id]).catch(() => [])),
  ];
  await db.batch([
    ...staff.map((item) => ['DELETE FROM users WHERE id = ?', [item.user_id]]), // their logins go with the branch
    ['DELETE FROM branches WHERE id = ?', [id]],
    [recomputeSql(), []],
  ]);
}

// ---- stock of one branch -----------------------------------------------------------------------------------------------------
export async function stockPage(db, branchId, { q: query = '', page = 1, limit = 30 } = {}) {
  const like = `%${String(query).trim().toLowerCase().replace(/[%_]/g, '')}%`;
  const where = query ? "WHERE LOWER(p.name) LIKE ? OR LOWER(COALESCE(v.sku, '')) LIKE ?" : '';
  const params = query ? [like, like] : [];
  const rows = await db.all(
    `SELECT v.id AS variant_id, p.name, v.size, v.color, v.extra, v.sku, COALESCE(s.stock, 0) AS stock
     FROM product_variants v JOIN products p ON p.id = v.product_id LEFT JOIN branch_stock s ON s.variant_id = v.id AND s.branch_id = ?
     ${where} ORDER BY p.name, v.color, v.size LIMIT ? OFFSET ?`,
    [branchId, ...params, limit, (page - 1) * limit],
  );
  const total = Number(
    (
      await db.first(
        `SELECT COUNT(*) AS n FROM product_variants v JOIN products p ON p.id = v.product_id ${where}`,
        params,
      )
    )?.n || 0,
  );
  return {
    items: rows.map((row) => ({ ...row, extra: parseExtra(row.extra), stock: Number(row.stock) })),
    total,
    page,
    limit,
  };
}

// items: [{ variantId, stock }]. Sets the branch's stock and refreshes the shop-wide totals of those variants.
export async function setStock(db, branchId, items, user = null) {
  if (!(await findBranch(db, branchId))) throw notFound('Branch not found');
  if (await trackingOn(db))
    throw conflict(
      'Stock cannot be typed in any more. Use Receive stock, a transfer, a stock count or an adjustment, so every change has a reason.',
    );
  if (!Array.isArray(items) || !items.length) throw badRequest('Nothing to save');
  if (items.length > 500) throw badRequest('Too many rows at once');
  const clean = items.map((item) => {
    const number = Number(item.stock);
    if (
      typeof item.variantId !== 'string' ||
      !Number.isInteger(number) ||
      number < 0 ||
      number > 1000000
    )
      throw badRequest('Stock must be a whole number, 0 or more');
    return { variantId: item.variantId, stock: number };
  });
  const known = new Set(
    (
      await db.all(
        `SELECT id FROM product_variants WHERE id IN (${inList(clean.length)})`,
        clean.map((item) => item.variantId),
      )
    ).map((item) => item.id),
  );
  const ok = clean.filter((item) => known.has(item.variantId));
  if (!ok.length) throw badRequest('Those items do not exist any more. Reload the page.');
  const before = new Map(
    (
      await db.all(
        `SELECT variant_id, stock FROM branch_stock WHERE branch_id = ? AND variant_id IN (${inList(ok.length)})`,
        [branchId, ...ok.map((item) => item.variantId)],
      )
    ).map((item) => [item.variant_id, Number(item.stock)]),
  );
  const loc = { type: 'branch', id: branchId };
  await db.batch([
    ...ok.map((item) => [
      `INSERT INTO branch_stock (branch_id, variant_id, stock) VALUES (?, ?, ?) ON CONFLICT (branch_id, variant_id) DO UPDATE SET stock = excluded.stock`,
      [branchId, item.variantId, item.stock],
    ]),
    ...ok
      .filter((item) => item.stock !== (before.get(item.variantId) || 0))
      .map((item) =>
        movementStmt({
          loc,
          variantId: item.variantId,
          delta: item.stock - (before.get(item.variantId) || 0),
          kind: 'count',
          note: 'Stock typed in',
          by: byOf(user),
        }),
      ),
    ...ok.map((item) => [recomputeSql(' WHERE id = ?'), [item.variantId]]),
  ]);
  return { saved: ok.length };
}

// ---- moving an order to another branch (admin) ------------------------------------------------------------------------------------
export async function reassign(db, order, branchId) {
  const { fulfilment } = order;
  if (!fulfilment) throw badRequest('This order was placed before branches were turned on.');
  if (!['pending', 'confirmed'].includes(order.status))
    throw badRequest('Only orders that are not shipped yet can move to another branch.');
  if (fulfilment.branch_id === branchId) return;
  const to = await findBranch(db, branchId);
  if (!to || !to.is_active) throw badRequest('Choose an active branch.');
  if (fulfilment.method === 'pickup' && !to.pickup)
    throw badRequest(`${to.name} does not offer pickup.`);
  const short = [];
  for (const item of order.items) {
    const row = await db.first(
      'SELECT stock FROM branch_stock WHERE branch_id = ? AND variant_id = ?',
      [branchId, item.variant_id],
    );
    if ((Number(row?.stock) || 0) < item.qty) short.push(item.name);
  }
  if (short.length)
    throw badRequest(
      `${to.name} does not have enough of: ${short.slice(0, 3).join(', ')}${short.length > 3 ? '…' : ''}`,
    );
  const km =
    fulfilment.lat != null && fulfilment.lng != null
      ? round1(distanceKm(fulfilment.lat, fulfilment.lng, to.lat, to.lng))
      : null;
  const back = await restoreForOrder(db, fulfilment.branch_id, order.id, order.items); // expiry batches: units go back where they came from
  const take = await allocateForOrder(db, branchId, order.id, order.items);
  await db.batch([
    ...branchStockStatements(fulfilment.branch_id, order.items, -1, {
      kind: 'return',
      ref: { type: 'order', id: order.id },
      note: 'Order moved to another branch',
    }), // back to the old branch
    ...branchStockStatements(branchId, order.items, 1, {
      kind: 'sale',
      ref: { type: 'order', id: order.id },
      note: 'Order moved here',
    }),
    ...back,
    ...take,
    [
      `UPDATE order_fulfilment SET branch_id = ?, branch_name = ?, branch_phone = ?, branch_address = ?, distance_km = ?, assigned_at = ? WHERE order_id = ?`,
      [
        to.id,
        to.name,
        to.phone || null,
        `${to.address}${to.city ? `, ${to.city}` : ''}`,
        km,
        nowIso(),
        order.id,
      ],
    ],
  ]);
}
