// FBR settings: the add-on switch, the businesses (NTNs), each branch's point-of-sale id, and how each product is taxed.
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';
import { MODES, MOCK_TOKEN, rateValueOf, tokenName } from './rules.js';

const text = (content, name, { max, required = false } = {}) => {
  const label =
    typeof content === 'string' ? content.trim() : content == null ? '' : String(content).trim();
  if (!label && required) throw badRequest(`${name} is required`);
  if (label.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return label;
};

export async function getStore(db) {
  let result = null;
  try {
    result = await db.first('SELECT * FROM store_fbr WHERE id = 1');
  } catch {
    /* table not created yet */
  }
  return {
    enabled: !!Number(result?.enabled),
    mode: MODES.includes(result?.mode) ? result.mode : 'mock',
    mock_down: !!Number(result?.mock_down),
    pos_fee: Number(result?.pos_fee) || 0,
    default_profile: result?.default_profile || null,
    defaults: {
      hs_code: result?.hs_code || '',
      uom: result?.uom || '',
      sale_type: result?.sale_type || '',
      rate: result?.rate || '',
    },
  };
}
export async function requireFbr(db) {
  if (!(await getStore(db)).enabled)
    throw notFound('FBR invoicing is not turned on for this store.');
}

export const listProfiles = (db) =>
  db.all('SELECT * FROM fbr_profiles ORDER BY created_at').catch(() => []);

export function cleanProfile(body = {}) {
  const ntn = text(body.ntn, 'NTN or CNIC', { max: 20, required: true }).replace(/[-\s]/g, '');
  if (!/^(\d{7}|\d{13})$/.test(ntn))
    throw badRequest('NTN must be 7 digits, or a CNIC of 13 digits');
  const province = text(body.province, 'Province', { max: 60, required: true });
  return {
    business_name: text(body.business_name, 'Business name', { max: 120, required: true }),
    ntn,
    strn: text(body.strn, 'Sales tax registration number', { max: 30 }) || null,
    province,
    address: text(body.address, 'Address', { max: 200, required: true }),
  };
}
const keyOf = (value, taken) => {
  let content = String(value.token_key || value.business_name || 'BUSINESS')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
  if (!content) content = 'BUSINESS';
  let out = content;
  for (let index = 2; taken.has(out); index += 1) out = `${content}${index}`;
  return out;
};

// The business details of the store's own (default) business, created on first save.
export async function saveDefaultBusiness(db, body) {
  const profile = cleanProfile(body);
  const store = await getStore(db);
  const now = nowIso();
  let id = store.default_profile;
  if (id && (await db.first('SELECT id FROM fbr_profiles WHERE id = ?', [id]))) {
    await db.run(
      'UPDATE fbr_profiles SET business_name = ?, ntn = ?, strn = ?, province = ?, address = ? WHERE id = ?',
      [profile.business_name, profile.ntn, profile.strn, profile.province, profile.address, id],
    );
  } else {
    id = newId();
    await db.run(
      'INSERT INTO fbr_profiles (id, token_key, business_name, ntn, strn, province, address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        keyOf(
          { token_key: 'MAIN' },
          new Set((await listProfiles(db)).map((item) => item.token_key)),
        ),
        profile.business_name,
        profile.ntn,
        profile.strn,
        profile.province,
        profile.address,
        now,
      ],
    );
    await db.run(
      `INSERT INTO store_fbr (id, enabled, mode, default_profile, updated_at) VALUES (1, 0, 'mock', ?, ?)
       ON CONFLICT (id) DO UPDATE SET default_profile = excluded.default_profile, updated_at = excluded.updated_at`,
      [id, now],
    );
  }
  return id;
}

export async function addBusiness(db, body) {
  const profile = cleanProfile(body);
  const taken = new Set((await listProfiles(db)).map((item) => item.token_key));
  const id = newId();
  const token_key = keyOf(body, taken);
  await db.run(
    'INSERT INTO fbr_profiles (id, token_key, business_name, ntn, strn, province, address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      id,
      token_key,
      profile.business_name,
      profile.ntn,
      profile.strn,
      profile.province,
      profile.address,
      nowIso(),
    ],
  );
  return { id, token_key };
}
export async function updateBusiness(db, id, body) {
  const profile = cleanProfile(body);
  const result = await db.run(
    'UPDATE fbr_profiles SET business_name = ?, ntn = ?, strn = ?, province = ?, address = ? WHERE id = ?',
    [profile.business_name, profile.ntn, profile.strn, profile.province, profile.address, id],
  );
  if (!result.changes) throw notFound('Business not found');
}
export async function removeBusiness(db, id) {
  const store = await getStore(db);
  if (id === store.default_profile) throw badRequest("The store's own business cannot be removed");
  if (await db.first('SELECT 1 AS x FROM fbr_invoices WHERE profile_id = ? LIMIT 1', [id]))
    throw badRequest('Invoices were already sent for this business, so it cannot be removed');
  await db.batch([
    ['UPDATE branch_fbr SET profile_id = NULL WHERE profile_id = ?', [id]],
    ['DELETE FROM fbr_scenarios WHERE profile_id = ?', [id]],
    ['DELETE FROM fbr_profiles WHERE id = ?', [id]],
  ]);
}

// The store-wide switches an admin may change: mode, mock outage, and what an untaxed product is sold as.
export async function saveSettings(db, body = {}) {
  const cur = await getStore(db);
  const mode = body.mode === undefined ? cur.mode : body.mode;
  if (!MODES.includes(mode)) throw badRequest('Mode must be mock, sandbox or production');
  const object = { ...cur.defaults };
  for (const [key, max] of [
    ['hs_code', 30],
    ['uom', 80],
    ['sale_type', 120],
    ['rate', 20],
  ])
    if (body[key] !== undefined) object[key] = text(body[key], key, { max });
  const down = body.mock_down === undefined ? cur.mock_down : !!body.mock_down;
  await db.run(
    `INSERT INTO store_fbr (id, enabled, mode, hs_code, uom, sale_type, rate, rate_value, mock_down, updated_at) VALUES (1, 0, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET mode = excluded.mode, hs_code = excluded.hs_code, uom = excluded.uom, sale_type = excluded.sale_type,
       rate = excluded.rate, rate_value = excluded.rate_value, mock_down = excluded.mock_down, updated_at = excluded.updated_at`,
    [
      mode,
      object.hs_code || null,
      object.uom || null,
      object.sale_type || null,
      object.rate || null,
      rateValueOf(object.rate),
      down ? 1 : 0,
      nowIso(),
    ],
  );
}

// ---- branches ---------------------------------------------------------------------------------------------------------------------------
export async function branchRows(db) {
  return db
    .all(
      `SELECT b.id, b.name, b.city, b.is_active, f.profile_id, f.pos_id FROM branches b LEFT JOIN branch_fbr f ON f.branch_id = b.id ORDER BY b.sort_order, b.name`,
    )
    .catch(() => []);
}
export async function saveBranch(db, branchId, body = {}) {
  if (!(await db.first('SELECT id FROM branches WHERE id = ?', [branchId])))
    throw notFound('Branch not found');
  const posId = text(body.pos_id, 'Point-of-sale ID', { max: 40 });
  let profileId = body.profile_id || null;
  if (profileId && !(await db.first('SELECT id FROM fbr_profiles WHERE id = ?', [profileId])))
    throw badRequest('That business does not exist');
  const store = await getStore(db);
  if (profileId === store.default_profile) profileId = null;
  await db.run(
    `INSERT INTO branch_fbr (branch_id, profile_id, pos_id) VALUES (?, ?, ?)
     ON CONFLICT (branch_id) DO UPDATE SET profile_id = excluded.profile_id, pos_id = excluded.pos_id`,
    [branchId, profileId, posId || null],
  );
}
// The business a branch sells for, and its outlet id.
export async function profileOfBranch(db, branchId) {
  const store = await getStore(db);
  const value = branchId
    ? await db.first('SELECT profile_id, pos_id FROM branch_fbr WHERE branch_id = ?', [branchId])
    : null;
  const id = value?.profile_id || store.default_profile;
  const profile = id ? await db.first('SELECT * FROM fbr_profiles WHERE id = ?', [id]) : null;
  return {
    profile,
    isDefault: !!profile && profile.id === store.default_profile,
    posId: value?.pos_id || '',
  };
}
// The token for a business in a mode: the mock has its own; the real ones live in the store's secret settings.
export function tokenFor(env, mode, profile, isDefault) {
  const name = tokenName(mode, profile || { token_key: '' }, isDefault);
  if (mode === 'mock') return { token: MOCK_TOKEN, name, isSet: true };
  const token = String(env?.[name] || '').trim();
  return { token, name, isSet: !!token };
}

// ---- tax details of products -----------------------------------------------------------------------------------------------------------------
export async function productTax(db, productId) {
  return (await db.first('SELECT * FROM product_tax WHERE product_id = ?', [productId])) || null;
}
export async function saveProductTax(db, productId, body = {}) {
  if (!(await db.first('SELECT id FROM products WHERE id = ?', [productId])))
    throw notFound('Product not found');
  const object = {
    hs_code: text(body.hs_code, 'HS code', { max: 30 }),
    uom: text(body.uom, 'Unit', { max: 80 }),
    sale_type: text(body.sale_type, 'Sale type', { max: 120 }),
    rate: text(body.rate, 'Tax rate', { max: 20 }),
    sro_schedule: text(body.sro_schedule, 'SRO schedule', { max: 60 }),
    sro_item_serial: text(body.sro_item_serial, 'SRO item', { max: 30 }),
  };
  const fixed =
    body.fixed_value === '' || body.fixed_value == null ? null : Number(body.fixed_value);
  if (fixed !== null && (!Number.isInteger(fixed) || fixed < 0))
    throw badRequest('Fixed value must be a whole number');
  if (object.hs_code && !/^[0-9.]{4,20}$/.test(object.hs_code))
    throw badRequest('HS code looks like 6109.1000');
  if (!Object.values(object).some(Boolean) && fixed === null) {
    await db.run('DELETE FROM product_tax WHERE product_id = ?', [productId]);
    return null;
  }
  await db.run(
    `INSERT INTO product_tax (product_id, hs_code, uom, sale_type, rate, rate_value, sro_schedule, sro_item_serial, fixed_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (product_id) DO UPDATE SET hs_code = excluded.hs_code, uom = excluded.uom, sale_type = excluded.sale_type, rate = excluded.rate,
       rate_value = excluded.rate_value, sro_schedule = excluded.sro_schedule, sro_item_serial = excluded.sro_item_serial, fixed_value = excluded.fixed_value`,
    [
      productId,
      object.hs_code || null,
      object.uom || null,
      object.sale_type || null,
      object.rate || null,
      object.rate ? rateValueOf(object.rate) : null,
      object.sro_schedule || null,
      object.sro_item_serial || null,
      fixed,
    ],
  );
  return productTax(db, productId);
}
// What each product is taxed as: its own details, filling the gaps from the store's defaults.
export async function effectiveTax(db, productIds) {
  const [store, rows] = await Promise.all([
    getStore(db),
    productIds.length
      ? db.all(
          `SELECT * FROM product_tax WHERE product_id IN (${productIds.map(() => '?').join(',')})`,
          productIds,
        )
      : [],
  ]);
  const own = new Map(rows.map((row) => [row.product_id, row]));
  const { defaults } = store;
  const out = new Map();
  for (const id of productIds) {
    const object = own.get(id) || {};
    const rate = object.rate || defaults.rate;
    out.set(id, {
      hs_code: object.hs_code || defaults.hs_code,
      uom: object.uom || defaults.uom,
      sale_type: object.sale_type || defaults.sale_type,
      rate,
      rate_value: object.rate ? Number(object.rate_value) || 0 : rateValueOf(defaults.rate),
      sro_schedule: object.sro_schedule || '',
      sro_item_serial: object.sro_item_serial || '',
      fixed_value: object.fixed_value == null ? 0 : Number(object.fixed_value),
      own: !!own.get(id),
    });
  }
  return out;
}
