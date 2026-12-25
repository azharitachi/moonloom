// Warehouses: the places that hold stock for the branches. The central warehouse is the first one; more can be added.
// Add-on (table store_warehouse) switched on by the service owner. Needs Branches.
import { badRequest, conflict, forbidden, HttpError, notFound } from '../../../shared/lib/http.js';
import { newId, nowIso } from '../../../shared/lib/ids.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { hashPassword } from '../../../shared/lib/password.js';
import * as validate from '../../../shared/lib/validate.js';
import * as users from '../../../shared/repos/userRepo.js';
import * as subscription from '../../../shared/services/store/subscription.js';
import { trackingOn, warehouseMode } from '../../../shared/services/stock/ledger.js';

export async function requireEnabled(db) {
  const currentWarehouseMode = await warehouseMode(db);
  if (!currentWarehouseMode.enabled)
    throw new HttpError(404, 'Warehouses are not part of your plan.', { code: 'not_enabled' });
  return currentWarehouseMode;
}

// The Stock area is for stores with warehouses and for stores with branches that switched stock tracking on.
export async function requireTracking(db) {
  if (!(await trackingOn(db)))
    throw new HttpError(404, 'Stock tracking is not switched on.', { code: 'not_enabled' });
}

const str = (val, name, { max, required = true }) => {
  const text = typeof val === 'string' ? val.trim() : '';
  if (!text && required) throw badRequest(`${name} is required`);
  if (text.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return text;
};

// ---- settings kept in the shared settings table ---------------------------------------------------------------------------------------
const DEFAULTS = { writeoff_limit: 0, warn_days: 60 };
export async function getSettings(db) {
  const rows = await db.all(
    "SELECT key, value FROM settings WHERE key IN ('writeoff_limit', 'warn_days')",
  );
  const out = { ...DEFAULTS };
  for (const row of rows) out[row.key] = Number(row.value) || 0;
  return out;
}
export async function saveSettings(db, body = {}) {
  const next = {
    writeoff_limit: validate.int(body.writeoff_limit ?? 0, 'Auto-approve limit', {
      min: 0,
      max: 1_000_000_000,
    }),
    warn_days: validate.int(body.warn_days ?? 60, 'Warn days', { min: 1, max: 730 }),
  };
  await db.batch(
    Object.entries(next).map(([key, val]) => [
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, String(val)],
    ]),
  );
  return next;
}

// ---- the warehouses -----------------------------------------------------------------------------------------------------------------------
const findWarehouse = (db, id) => db.first('SELECT * FROM warehouses WHERE id = ?', [id]);
const shape = (where) => ({
  ...where,
  is_central: !!Number(where.is_central),
  is_active: !!Number(where.is_active),
});

export async function snapshot(db) {
  const currentWarehouseMode = await warehouseMode(db);
  const used = currentWarehouseMode.enabled
    ? Number((await db.first('SELECT COUNT(*) AS n FROM warehouses'))?.n || 0)
    : 0;
  return { enabled: currentWarehouseMode.enabled, limit: currentWarehouseMode.max, used };
}
export async function list(db) {
  const units = new Map(
    (
      await db.all(
        'SELECT warehouse_id AS id, COALESCE(SUM(stock), 0) AS n, COUNT(CASE WHEN stock > 0 THEN 1 END) AS lines FROM warehouse_stock GROUP BY warehouse_id',
      )
    ).map((item) => [item.id, item]),
  );
  const people = new Map(
    (
      await db.all(
        'SELECT warehouse_id AS id, COUNT(*) AS n FROM warehouse_staff GROUP BY warehouse_id',
      )
    ).map((item) => [item.id, Number(item.n)]),
  );
  const rows = await db.all('SELECT * FROM warehouses ORDER BY is_central DESC, name');
  return rows.map((where) => ({
    ...shape(where),
    units: Number(units.get(where.id)?.n || 0),
    lines: Number(units.get(where.id)?.lines || 0),
    staff: people.get(where.id) || 0,
  }));
}

function parse(value = {}) {
  const phone = str(value.phone, 'Phone', { max: 20, required: false });
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) throw badRequest('The phone does not look right');
  return {
    name: str(value.name, 'Name', { max: 80 }),
    code: str(value.code, 'Short code', { max: 12, required: false }).toUpperCase() || null,
    city: str(value.city, 'City', { max: 80, required: false }),
    address: str(value.address, 'Address', { max: 300, required: false }),
    phone: phone || null,
    is_active: value.is_active === undefined ? 1 : value.is_active ? 1 : 0,
  };
}
async function nameTaken(db, name, exceptId) {
  const row = await db.first('SELECT id FROM warehouses WHERE LOWER(name) = LOWER(?)', [name]);
  if (row && row.id !== exceptId) throw conflict('A warehouse with this name already exists.');
}
const limitError = (max, text) => {
  const item = text?.support?.email || text?.support?.phone || text?.support?.whatsapp || '';
  return new HttpError(
    403,
    `Your plan allows up to ${max} warehouses. Ask ${text?.support?.name || 'us'}${item ? ` (${item})` : ''} to raise the limit.`,
    { code: 'limit_reached', kind: 'warehouses', limit: max },
  );
};

export async function create(db, body) {
  const enabled = await requireEnabled(db);
  const where = parse(body);
  await nameTaken(db, where.name);
  const used = Number((await db.first('SELECT COUNT(*) AS n FROM warehouses'))?.n || 0);
  if (enabled.max && used >= enabled.max)
    throw limitError(enabled.max, await subscription.status(db));
  const id = newId();
  await db.run(
    'INSERT INTO warehouses (id, name, code, city, address, phone, is_central, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      where.name,
      where.code,
      where.city,
      where.address,
      where.phone,
      used === 0 ? 1 : 0,
      where.is_active,
      nowIso(),
    ],
  ); // the first one is the central warehouse
  if (
    enabled.max &&
    Number((await db.first('SELECT COUNT(*) AS n FROM warehouses'))?.n || 0) > enabled.max
  ) {
    await db.run('DELETE FROM warehouses WHERE id = ?', [id]);
    throw limitError(enabled.max, await subscription.status(db));
  }
  return shape(await findWarehouse(db, id));
}
export async function update(db, id, body) {
  await requireEnabled(db);
  const old = await findWarehouse(db, id);
  if (!old) throw notFound('Warehouse not found');
  const where = parse({ ...old, ...body });
  await nameTaken(db, where.name, id);
  if (old.is_central && !where.is_active)
    throw badRequest(
      'The central warehouse cannot be switched off. Make another warehouse central first.',
    );
  const stmts = [];
  if (body.is_central && !old.is_central) stmts.push(['UPDATE warehouses SET is_central = 0', []]);
  stmts.push([
    'UPDATE warehouses SET name = ?, code = ?, city = ?, address = ?, phone = ?, is_active = ?, is_central = ? WHERE id = ?',
    [
      where.name,
      where.code,
      where.city,
      where.address,
      where.phone,
      where.is_active,
      body.is_central || old.is_central ? 1 : 0,
      id,
    ],
  ]);
  await db.batch(stmts);
  return shape(await findWarehouse(db, id));
}
export async function remove(db, id) {
  await requireEnabled(db);
  const where = await findWarehouse(db, id);
  if (!where) throw notFound('Warehouse not found');
  const held = Number(
    (
      await db.first(
        'SELECT COALESCE(SUM(stock), 0) AS n FROM warehouse_stock WHERE warehouse_id = ?',
        [id],
      )
    )?.n || 0,
  );
  if (held > 0)
    throw conflict(
      `This warehouse still holds ${held} unit${held === 1 ? '' : 's'}. Transfer or write them off first, or make the warehouse inactive.`,
    );
  const open = Number(
    (
      await db.first(
        "SELECT COUNT(*) AS n FROM stock_transfers WHERE status IN ('requested', 'approved', 'dispatched') AND ((from_type = 'warehouse' AND from_id = ?) OR (to_type = 'warehouse' AND to_id = ?))",
        [id, id],
      )
    )?.n || 0,
  );
  if (open)
    throw conflict(
      `${open} transfer${open === 1 ? ' is' : 's are'} still open at this warehouse. Finish or cancel them first.`,
    );
  if (where.is_central && Number((await db.first('SELECT COUNT(*) AS n FROM warehouses'))?.n) > 1)
    throw conflict('Make another warehouse central before removing this one.');
  const staff = await db.all('SELECT user_id FROM warehouse_staff WHERE warehouse_id = ?', [id]);
  await db.batch([
    ...staff.map((item) => ['DELETE FROM users WHERE id = ?', [item.user_id]]),
    ['DELETE FROM warehouse_stock WHERE warehouse_id = ?', [id]],
    ['DELETE FROM stock_levels WHERE loc_type = ? AND loc_id = ?', ['warehouse', id]],
    ['DELETE FROM warehouses WHERE id = ?', [id]],
  ]);
}

// ---- warehouse staff ---------------------------------------------------------------------------------------------------------------------------
export const listStaff = (db, id) =>
  db.all(
    'SELECT u.id, u.name, u.email, u.phone, u.created_at FROM warehouse_staff s JOIN users u ON u.id = s.user_id WHERE s.warehouse_id = ? ORDER BY u.created_at',
    [id],
  );
export async function createStaff(db, id, body = {}) {
  if (!(await findWarehouse(db, id))) throw notFound('Warehouse not found');
  const data = {
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    passwordHash: await hashPassword(validate.password(body.password)),
    role: 'warehouse',
  };
  if (await users.findByEmail(db, data.email))
    throw conflict('An account with this email already exists. Use another email.');
  const { id: uid, statement } = users.insertStatement(data);
  await db.batch([
    statement,
    ['INSERT INTO warehouse_staff (user_id, warehouse_id) VALUES (?, ?)', [uid, id]],
  ]);
  return (await listStaff(db, id)).find((item) => item.id === uid);
}
async function staffRow(db, id, uid) {
  if (
    !(await db.first('SELECT user_id FROM warehouse_staff WHERE user_id = ? AND warehouse_id = ?', [
      uid,
      id,
    ]))
  )
    throw notFound('Staff member not found');
}
export async function removeStaff(db, id, uid) {
  await staffRow(db, id, uid);
  await db.run('DELETE FROM users WHERE id = ?', [uid]);
}
export async function resetStaffPassword(db, id, uid, password) {
  await staffRow(db, id, uid);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
    await hashPassword(validate.password(password)),
    uid,
  ]);
}
// The warehouse a signed-in warehouse user works for (checked on every request).
export async function warehouseOf(db, user) {
  if (user?.role !== 'warehouse') throw forbidden('Warehouse staff only');
  const where = await db.first(
    'SELECT w.* FROM warehouse_staff s JOIN warehouses w ON w.id = s.warehouse_id WHERE s.user_id = ?',
    [user.id],
  );
  if (!where) throw forbidden('This login is not linked to a warehouse any more');
  return where;
}
