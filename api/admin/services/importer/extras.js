// Branches, people (cashiers, pharmacists, branch staff) and promotions / coupons in the Excel import.
// Everything is checked with the same rules as the admin screens, and nothing is written until the whole file is clean.
import { newId, nowIso } from '../../../shared/lib/ids.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { hashPassword } from '../../../shared/lib/password.js';
import * as validate from '../../../shared/lib/validate.js';
import { parseDiscount } from '../discounts/input.js';
import { getMode, parseBranch } from '../../../shared/services/fulfilment/index.js';
import { getRxMode } from '../../../shared/services/rx/index.js';
import { getPosMode } from '../../../shared/services/pos/index.js';
import { warehouseMode } from '../../../shared/services/stock/ledger.js';
import { bool, int, norm, str } from './cells.js';

const num = (item) =>
  str(item) === '' ? undefined : Number(String(item).replace(/[^0-9.-]/g, ''));
const yes = (item, fallback) => bool(item, fallback);

// run one row's checks; a thrown message becomes an error on that row
function each(sheet, rows, errors, fn) {
  const out = [];
  for (const row of rows) {
    try {
      const item = fn(row);
      if (item) out.push({ ...item, __row: row.__row });
    } catch (error) {
      errors.push({ sheet, row: row.__row, message: error.message || String(error) });
    }
  }
  return out;
}
const dupes = (sheet, items, key, label, errors) => {
  const seen = new Map();
  for (const it of items) {
    const name = key(it);
    if (seen.has(name))
      errors.push({
        sheet,
        row: it.__row,
        message: `${label} "${name}" is listed twice (also on row ${seen.get(name)})`,
      });
    else seen.set(name, it.__row);
  }
};

// ---- branches ---------------------------------------------------------------------------------------------------------------
// Returns the plan and the list the catalogue should use for "stock:<Branch>" columns (existing + new, with their ids).
export async function planBranches(db, rows, errors, warnings) {
  const mode = await getMode(db);
  if (!rows)
    return {
      plan: null,
      all: mode.enabled ? await db.all('SELECT id, name FROM branches') : null,
      mode,
    };
  if (!mode.enabled) {
    warnings.push({
      sheet: 'Branches',
      message:
        'Skipped: branches are not switched on for this store. Ask your service provider (or use the Console) to switch them on, then import again.',
    });
    return { plan: null, all: null, mode, skipped: true };
  }
  const existing = await db.all('SELECT id, name FROM branches');
  const byName = new Map(existing.map((item) => [norm(item.name), item]));
  const items = each('Branches', rows, errors, (row) => {
    const flagOf = (item, data) => {
      const currentYes = yes(item, data);
      if (currentYes === null) throw new Error('delivers / pickup / active must be yes or no');
      return currentYes;
    };
    const branch = parseBranch({
      name: str(row.name),
      address: str(row.address),
      city: str(row.city),
      phone: str(row.phone),
      email: str(row.email),
      hours: str(row.hours),
      lat: num(row.lat),
      lng: num(row.lng),
      delivers: flagOf(row.delivers, 1),
      pickup: flagOf(row.pickup, 1),
      radius_km: num(row.radius_km) ?? 0,
      delivery_fee: num(row.delivery_fee) ?? null,
      is_active: flagOf(row.active, 1),
    });
    if (Number.isNaN(branch.lat) || Number.isNaN(branch.lng))
      throw new Error('lat and lng must be numbers');
    const old = byName.get(norm(branch.name));
    return { ...branch, id: old?.id || newId(), isNew: !old };
  });
  dupes('Branches', items, (item) => norm(item.name), 'branch', errors);
  const added = items.filter((item) => item.isNew).length;
  if (mode.max && existing.length + added > mode.max)
    errors.push({
      sheet: 'Branches',
      message: `Your plan allows up to ${mode.max} branches. The store has ${existing.length} and this file adds ${added}.`,
    });
  const all = [
    ...existing.filter((item) => !items.some((entry) => entry.id === item.id)),
    ...items.map((item) => ({ id: item.id, name: item.name })),
  ];
  return { plan: items, all, mode };
}

export function branchStatements(items) {
  items = items || [];
  const list = [];
  for (const item of items) {
    if (item.isNew) {
      list.push([
        `INSERT INTO branches (id, name, address, city, phone, email, hours, lat, lng, delivers, pickup, radius_km, delivery_fee, is_active, sort_order, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) FROM branches), 0) + 1, ?)`,
        [
          item.id,
          item.name,
          item.address,
          item.city,
          item.phone || null,
          item.email || null,
          item.hours || null,
          item.lat,
          item.lng,
          item.delivers,
          item.pickup,
          item.radius_km,
          item.delivery_fee,
          item.is_active,
          nowIso(),
        ],
      ]);
    } else {
      list.push([
        'UPDATE branches SET address = ?, city = ?, phone = ?, email = ?, hours = ?, lat = ?, lng = ?, delivers = ?, pickup = ?, radius_km = ?, delivery_fee = ?, is_active = ? WHERE id = ?',
        [
          item.address,
          item.city,
          item.phone || null,
          item.email || null,
          item.hours || null,
          item.lat,
          item.lng,
          item.delivers,
          item.pickup,
          item.radius_km,
          item.delivery_fee,
          item.is_active,
          item.id,
        ],
      ]);
    }
  }
  return list;
}

// ---- warehouses and minimum levels ------------------------------------------------------------------------------------------------
export async function planWarehouses(db, rows, errors, warnings) {
  const mode = await warehouseMode(db);
  if (!rows)
    return {
      plan: null,
      all: mode.enabled ? await db.all('SELECT id, name FROM warehouses') : null,
      mode,
    };
  if (!mode.enabled) {
    warnings.push({
      sheet: 'Warehouses',
      message:
        'Skipped: warehouses are not switched on for this store. Ask your service provider (or use the Console) to switch them on, then import again.',
    });
    return { plan: null, all: null, mode, skipped: true };
  }
  const existing = await db.all('SELECT id, name FROM warehouses');
  const byName = new Map(existing.map((item) => [norm(item.name), item]));
  const items = each('Warehouses', rows, errors, (row) => {
    const name = validate.text(str(row.name), 'Name', { max: 80 });
    const phone = str(row.phone);
    if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone))
      throw new Error('The phone does not look right');
    const central = yes(row.central, 0);
    const active = yes(row.active, 1);
    if (central === null || active === null)
      throw new Error('central and active must be yes or no');
    const old = byName.get(norm(name));
    return {
      name,
      code: str(row.code).slice(0, 12).toUpperCase() || null,
      city: str(row.city).slice(0, 80),
      address: str(row.address).slice(0, 300),
      phone: phone || null,
      central,
      active,
      id: old?.id || newId(),
      isNew: !old,
    };
  });
  dupes('Warehouses', items, (item) => norm(item.name), 'warehouse', errors);
  const added = items.filter((item) => item.isNew).length;
  if (mode.max && existing.length + added > mode.max)
    errors.push({
      sheet: 'Warehouses',
      message: `Your plan allows up to ${mode.max} warehouses. The store has ${existing.length} and this file adds ${added}.`,
    });
  if (items.filter((item) => item.central).length > 1)
    errors.push({ sheet: 'Warehouses', message: 'Only one warehouse can be the central one.' });
  const all = [
    ...existing.filter((item) => !items.some((entry) => entry.id === item.id)),
    ...items.map((item) => ({ id: item.id, name: item.name })),
  ];
  return {
    plan: items,
    all,
    mode,
    hadCentral: !!(await db.first('SELECT id FROM warehouses WHERE is_central = 1')),
  };
}
export function warehouseStatements(items, hadCentral) {
  const list = [];
  let first = !hadCentral;
  for (const item of items || []) {
    const central =
      item.central || (item.isNew && first && !(items || []).some((entry) => entry.central))
        ? 1
        : 0;
    if (item.isNew) {
      if (central) list.push(['UPDATE warehouses SET is_central = 0', []]);
      list.push([
        'INSERT INTO warehouses (id, name, code, city, address, phone, is_central, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          item.id,
          item.name,
          item.code,
          item.city,
          item.address,
          item.phone,
          central,
          item.active,
          nowIso(),
        ],
      ]);
      first = false;
    } else {
      if (item.central) list.push(['UPDATE warehouses SET is_central = 0', []]);
      list.push([
        'UPDATE warehouses SET code = ?, city = ?, address = ?, phone = ?, is_active = ?, is_central = CASE WHEN ? = 1 THEN 1 ELSE is_central END WHERE id = ?',
        [
          item.code,
          item.city,
          item.address,
          item.phone,
          item.active,
          item.central ? 1 : 0,
          item.id,
        ],
      ]);
    }
  }
  return list;
}
// StockLevels sheet: location | product | size | color | min | target  (what a place wants to keep; below the minimum the app suggests a request)
export async function planLevels(db, rows, catalog, locations, errors, warnings) {
  if (!rows) return null;
  if (!(await warehouseMode(db)).enabled) {
    warnings.push({
      sheet: 'StockLevels',
      message: 'Skipped: warehouses are not switched on for this store.',
    });
    return null;
  }
  return each('StockLevels', rows, errors, (row) => {
    const loc = locations.find((location) => norm(location.name) === norm(row.location));
    if (!str(row.location)) throw new Error('location is required (a branch or warehouse name)');
    if (!loc) throw new Error(`there is no branch or warehouse called "${str(row.location)}"`);
    const med = catalog.find(
      (item) => norm(item.name) === norm(row.product) || norm(item.slug) === norm(row.product),
    );
    if (!med) throw new Error(`there is no product called "${str(row.product)}"`);
    const size = str(row.size) || 'Standard';
    const color = str(row.color) || 'Standard';
    const vr =
      med.variants.find(
        (variant) => norm(variant.size) === norm(size) && norm(variant.color) === norm(color),
      ) ||
      (!str(row.size) && !str(row.color) && med.variants.length === 1 ? med.variants[0] : null);
    if (!vr) throw new Error(`"${med.name}" has no variant ${size} / ${color}`);
    const min = int(row.min);
    const target = int(row.target);
    if (min == null || Number.isNaN(min) || min < 0)
      throw new Error('min must be a whole number (0 or more)');
    if (Number.isNaN(target) || (target != null && target < min))
      throw new Error('target must be a whole number, not lower than min');
    return { loc_type: loc.type, loc_id: loc.id, variant_id: vr.id, min, target: target ?? 0 };
  });
}
export const levelStatements = (items) =>
  (items || []).map((item) => [
    'INSERT INTO stock_levels (loc_type, loc_id, variant_id, min_qty, target_qty) VALUES (?, ?, ?, ?, ?) ON CONFLICT (loc_type, loc_id, variant_id) DO UPDATE SET min_qty = excluded.min_qty, target_qty = excluded.target_qty',
    [item.loc_type, item.loc_id, item.variant_id, item.min, item.target],
  ]);

// ---- people ---------------------------------------------------------------------------------------------------------------------
// kind: 'cashier' | 'pharmacist' | 'branch'.  A new login needs a password; an existing one keeps its password unless a new one is given.
async function planPeople(
  db,
  { sheet, rows, kind, branches, warehouses, errors, warnings, enabledCheck, limit },
) {
  if (!rows) return null;
  if (!(await enabledCheck())) {
    warnings.push({
      sheet,
      message: `Skipped: ${kind === 'pharmacist' ? 'prescriptions are' : kind === 'cashier' ? 'the till is' : kind === 'warehouse' ? 'warehouses are' : 'branches are'} not switched on for this store.`,
    });
    return null;
  }
  const roleOf = {
    cashier: 'cashier',
    pharmacist: 'pharmacist',
    branch: 'branch',
    warehouse: 'warehouse',
  }[kind];
  const items = [];
  for (const row of rows) {
    try {
      const email = validate.email(str(row.email).toLowerCase());
      const old = await db.first('SELECT id, role FROM users WHERE email = ?', [email]);
      if (old && old.role !== roleOf)
        throw new Error(`${email} already belongs to another kind of account`);
      const name = validate.text(str(row.name), 'Name', {
        max: kind === 'pharmacist' ? 80 : limits.personName,
      });
      const phone = str(row.phone) ? validate.phone(str(row.phone)) : null;
      const pw = str(row.password) === '' ? null : String(row.password);
      if (!old && pw === null) throw new Error('password is required for a new login');
      const hash = pw === null ? null : await hashPassword(validate.password(pw));
      const object = {
        email,
        name,
        phone,
        hash,
        id: old?.id || newId(),
        isNew: !old,
        role: roleOf,
        __row: row.__row,
      };
      if (kind === 'warehouse') {
        const item = (warehouses || []).find(
          (warehous) => norm(warehous.name) === norm(row.warehouse),
        );
        if (!str(row.warehouse)) throw new Error('warehouse is required');
        if (!item)
          throw new Error(
            `there is no warehouse called "${str(row.warehouse)}" (add it to the Warehouses sheet)`,
          );
        object.warehouse_id = item.id;
      } else if (kind !== 'pharmacist') {
        const value = (branches || []).find((branch) => norm(branch.name) === norm(row.branch));
        if (!str(row.branch)) throw new Error('branch is required');
        if (!value)
          throw new Error(
            `there is no branch called "${str(row.branch)}" (add it to the Branches sheet)`,
          );
        object.branch_id = value.id;
      }
      if (kind === 'cashier') {
        const pct = int(row.max_discount_pct);
        object.max = pct == null ? 0 : validate.int(pct, 'max_discount_pct', { min: 0, max: 100 });
        const refund = yes(row.can_refund, 1);
        if (refund === null) throw new Error('can_refund must be yes or no');
        object.refund = refund;
      }
      if (kind === 'pharmacist')
        object.license =
          validate.text(str(row.license_no), 'Licence number', { max: 40, required: false }) ||
          null;
      items.push(object);
    } catch (error) {
      errors.push({ sheet, row: row.__row, message: error.message || String(error) });
    }
  }
  dupes(sheet, items, (item) => item.email, 'email', errors);
  if (limit) {
    const have = Number((await db.first(limit.sql))?.n || 0);
    const added = items.filter((item) => item.isNew).length;
    if (limit.max > 0 && have + added > limit.max)
      errors.push({
        sheet,
        message: `Your plan allows ${limit.max} ${limit.word}. The store has ${have} and this file adds ${added}.`,
      });
  }
  return items;
}

export async function planCashiers(db, rows, branches, errors, warnings) {
  const mode = await getPosMode(db);
  return planPeople(db, {
    sheet: 'Cashiers',
    rows,
    kind: 'cashier',
    branches,
    errors,
    warnings,
    enabledCheck: async () => mode.enabled,
    limit: {
      sql: 'SELECT COUNT(*) AS n FROM pos_cashiers',
      max: mode.max,
      word: mode.max === 1 ? 'cashier' : 'cashiers',
    },
  });
}
export const planPharmacists = async (db, rows, errors, warnings) =>
  planPeople(db, {
    sheet: 'Pharmacists',
    rows,
    kind: 'pharmacist',
    errors,
    warnings,
    enabledCheck: async () => (await getRxMode(db)).enabled,
  });
export const planWarehouseStaff = async (db, rows, warehouses, errors, warnings) =>
  planPeople(db, {
    sheet: 'WarehouseStaff',
    rows,
    kind: 'warehouse',
    warehouses,
    errors,
    warnings,
    enabledCheck: async () => (await warehouseMode(db)).enabled,
  });
export const planStaff = async (db, rows, branches, errors, warnings) =>
  planPeople(db, {
    sheet: 'BranchStaff',
    rows,
    kind: 'branch',
    branches,
    errors,
    warnings,
    enabledCheck: async () => (await getMode(db)).enabled,
  });

export function peopleStatements(items, kind) {
  items = items || [];
  const list = [];
  for (const item of items) {
    if (item.isNew) {
      list.push([
        'INSERT INTO users (id, name, email, phone, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [item.id, item.name, item.email, item.phone, item.hash, item.role, nowIso()],
      ]);
      if (kind === 'cashier')
        list.push([
          'INSERT INTO pos_cashiers (user_id, branch_id, max_discount_pct, can_refund) VALUES (?, ?, ?, ?)',
          [item.id, item.branch_id, item.max, item.refund],
        ]);
      if (kind === 'pharmacist')
        list.push([
          'INSERT INTO rx_staff (user_id, license_no) VALUES (?, ?)',
          [item.id, item.license],
        ]);
      if (kind === 'branch')
        list.push([
          'INSERT INTO branch_staff (user_id, branch_id) VALUES (?, ?)',
          [item.id, item.branch_id],
        ]);
      if (kind === 'warehouse')
        list.push([
          'INSERT INTO warehouse_staff (user_id, warehouse_id) VALUES (?, ?)',
          [item.id, item.warehouse_id],
        ]);
    } else {
      list.push([
        'UPDATE users SET name = ?, phone = ? WHERE id = ?',
        [item.name, item.phone, item.id],
      ]);
      if (item.hash)
        list.push(['UPDATE users SET password_hash = ? WHERE id = ?', [item.hash, item.id]]);
      if (kind === 'cashier')
        list.push([
          'UPDATE pos_cashiers SET branch_id = ?, max_discount_pct = ?, can_refund = ? WHERE user_id = ?',
          [item.branch_id, item.max, item.refund, item.id],
        ]);
      if (kind === 'pharmacist')
        list.push([
          'UPDATE rx_staff SET license_no = ? WHERE user_id = ?',
          [item.license, item.id],
        ]);
      if (kind === 'branch')
        list.push([
          'UPDATE branch_staff SET branch_id = ? WHERE user_id = ?',
          [item.branch_id, item.id],
        ]);
      if (kind === 'warehouse')
        list.push([
          'UPDATE warehouse_staff SET warehouse_id = ? WHERE user_id = ?',
          [item.warehouse_id, item.id],
        ]);
    }
  }
  return list;
}

// ---- promotions and coupons -----------------------------------------------------------------------------------------------------
// `catalog`: [{ id, name, slug, variants: [{ id, size, color }] }] = what exists after this import.
function parseItems(text, catalog) {
  const out = [];
  for (const part of str(text)
    .split(/[;\n]+/)
    .map((currentPart) => currentPart.trim())
    .filter(Boolean)) {
    const match = part.match(/\s+x\s*(\d+)\s*$/i);
    const qty = match ? Number(match[1]) : 1;
    const [name, size, color] = (match ? part.slice(0, match.index) : part)
      .split('|')
      .map((currentPart) => currentPart.trim());
    const med = catalog.find(
      (item) => norm(item.name) === norm(name) || norm(item.slug) === norm(name),
    );
    if (!med)
      throw new Error(
        `product "${name}" was not found (use its name or slug from the Products sheet)`,
      );
    let variant_id = null;
    if (size || color) {
      const want = (value, other) => norm(value || 'Standard') === norm(other || 'Standard');
      const found = med.variants.find(
        (variant) => want(variant.size, size) && want(variant.color, color),
      );
      if (!found)
        throw new Error(
          `"${med.name}" has no variant ${[size, color].filter(Boolean).join(' / ')}`,
        );
      variant_id = found.id;
    }
    out.push({ product_id: med.id, variant_id, qty });
  }
  return out;
}

export async function planDiscounts(
  db,
  { promoRows, couponRows, catalog, replace, errors, warnings },
) {
  if (!promoRows && !couponRows) return null;
  const existing = replace ? [] : await db.all('SELECT id, name, code FROM discounts');
  const items = [];
  const common = (row) => ({
    description: str(row.description),
    starts_at: str(row.starts_at) || null,
    ends_at: str(row.ends_at) || null,
    badge: str(row.badge),
    usage_limit: str(row.usage_limit) === '' ? null : int(row.usage_limit),
    min_order: str(row.min_order) === '' ? 0 : int(row.min_order),
    is_active: (() => {
      const currentYes = yes(row.active, 1);
      if (currentYes === null) throw new Error('active must be yes or no');
      return currentYes;
    })(),
  });
  items.push(
    ...each('Promotions', promoRows || [], errors, (row) => {
      const kind = norm(row.kind);
      const type = norm(row.type);
      const discount = parseDiscount({
        ...common(row),
        name: str(row.name),
        kind,
        type,
        value: int(row.value),
        code: str(row.code),
        items: parseItems(row.items, catalog),
      });
      const old = existing.find((item) => norm(item.name) === norm(discount.name));
      return { d: discount, id: old?.id || null, sheet: 'Promotions' };
    }),
  );
  items.push(
    ...each('Coupons', couponRows || [], errors, (row) => {
      if (!str(row.code)) throw new Error('code is required');
      const discount = parseDiscount({
        ...common(row),
        name: str(row.name) || `Coupon ${str(row.code).toUpperCase()}`,
        kind: 'order',
        type: norm(row.type) || 'percent',
        value: int(row.value),
        code: str(row.code),
        items: [],
      });
      const old = existing.find((item) => item.code && item.code.toUpperCase() === discount.code);
      return { d: discount, id: old?.id || null, sheet: 'Coupons' };
    }),
  );
  dupes(
    'Promotions',
    items.filter((item) => item.d.code).map((item) => ({ ...item, __row: item.__row })),
    (item) => item.d.code,
    'code',
    errors,
  );
  dupes(
    'Promotions',
    items.filter((item) => item.sheet === 'Promotions'),
    (item) => norm(item.d.name),
    'promotion',
    errors,
  );
  // a code must not belong to some other promotion that is staying
  for (const item of items) {
    if (!item.d.code) continue;
    const other = existing.find(
      (error) => error.code && error.code.toUpperCase() === item.d.code && error.id !== item.id,
    );
    if (other)
      errors.push({
        sheet: item.sheet,
        row: item.__row,
        message: `the code ${item.d.code} is already used by "${other.name}"`,
      });
  }
  return items;
}

export async function applyDiscounts(db, items, { replace }) {
  if (replace) await db.run('DELETE FROM discounts', []);
  for (const item of items) {
    const object = { ...item.d };
    if (item.id && !replace) {
      await db.batch([
        [
          `UPDATE discounts SET name = ?, description = ?, kind = ?, type = ?, value = ?, starts_at = ?, ends_at = ?, is_active = ?, code = ?, min_order = ?, usage_limit = ?, badge = ? WHERE id = ?`,
          [
            object.name,
            object.description,
            object.kind,
            object.type,
            object.value,
            object.starts_at,
            object.ends_at,
            object.is_active,
            object.code,
            object.min_order,
            object.usage_limit,
            object.badge,
            item.id,
          ],
        ],
        ['DELETE FROM discount_items WHERE discount_id = ?', [item.id]],
        ...object.items.map((entry) => [
          'INSERT INTO discount_items (id, discount_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?, ?)',
          [newId(), item.id, entry.product_id, entry.variant_id || null, entry.qty || 1],
        ]),
      ]);
    } else {
      const id = newId();
      await db.batch([
        [
          `INSERT INTO discounts (id, name, description, kind, type, value, starts_at, ends_at, is_active, code, min_order, usage_limit, badge, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            object.name,
            object.description,
            object.kind,
            object.type,
            object.value,
            object.starts_at,
            object.ends_at,
            object.is_active,
            object.code,
            object.min_order,
            object.usage_limit,
            object.badge,
            nowIso(),
          ],
        ],
        ...object.items.map((entry) => [
          'INSERT INTO discount_items (id, discount_id, product_id, variant_id, qty) VALUES (?, ?, ?, ?, ?)',
          [newId(), id, entry.product_id, entry.variant_id || null, entry.qty || 1],
        ]),
      ]);
    }
  }
}
