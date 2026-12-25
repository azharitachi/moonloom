// Pharmacy: prescriptions. Products can be flagged "prescription required"; an order with such items waits for a pharmacist.
import { newId, nowIso } from '../../lib/ids.js';
import { cached } from '../../lib/memo.js';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../../lib/http.js';
import { hashPassword } from '../../lib/password.js';
import * as validate from '../../lib/validate.js';
import * as users from '../../repos/userRepo.js';
import { optionText as optText } from '../../lib/options.js';

export const DEFAULT_VALID_DAYS = 180;
export const VALID_DAYS = [30, 90, 180, 365];
const FILE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
const MAX_MB = 8;
const MAX_FILES_PER_ORDER = 5;

// ---- is it on? --------------------------------------------------------------------------------------------------------------------------
export const getRxMode = (db) =>
  cached(db, 'rx-mode', async () => {
    let row = null;
    try {
      row = await db.first('SELECT rx_enabled FROM store_rx WHERE id = 1');
    } catch {
      /* table not created yet */
    }
    return { enabled: !!Number(row?.rx_enabled) };
  });
export async function requireRx(db) {
  if (!(await getRxMode(db)).enabled)
    throw notFound('Prescriptions are not turned on for this store.');
}

// ---- which products need one ------------------------------------------------------------------------------------------------------
export async function flaggedProducts(db, productIds) {
  const ids = [...new Set(productIds)].filter(Boolean);
  if (!ids.length) return [];
  if (!(await getRxMode(db)).enabled) return [];
  const rows = await db.all(
    `SELECT x.product_id, p.name FROM product_rx x JOIN products p ON p.id = x.product_id WHERE x.product_id IN (${ids.map(() => '?').join(',')})`,
    ids,
  );
  return rows.map((row) => ({ product_id: row.product_id, name: row.name }));
}
export const flagStatements = (productId, required) =>
  required === undefined
    ? []
    : required
      ? [
          [
            'INSERT INTO product_rx (product_id) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM product_rx WHERE product_id = ?)',
            [productId, productId],
          ],
        ]
      : [['DELETE FROM product_rx WHERE product_id = ?', [productId]]];

// ---- the details the patient / cashier gives ------------------------------------------------------------------------------------
function parseDetails(value = {}) {
  const phone = typeof value.patientPhone === 'string' ? value.patientPhone.trim() : '';
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone))
    throw badRequest('The patient phone does not look right');
  return {
    patient_name: validate.text(value.patientName, 'Patient name', { max: 100 }),
    patient_phone: phone || null,
    doctor_name: validate.text(value.doctorName, 'Doctor name', { max: 100 }),
    doctor_reg:
      validate.text(value.doctorReg, 'Doctor registration number', { max: 40, required: false }) ||
      null,
  };
}

// The picture or PDF goes to a private place in R2: /api/media never serves it, only /api/rx/file/:id after a check.
async function storeFile(env, file) {
  if (!env.MEDIA) throw new HttpError(501, 'Uploading is not switched on for this store yet.');
  if (!file || typeof file === 'string')
    throw badRequest('Attach a photo or PDF of the prescription');
  const ext = FILE_TYPES[file.type];
  if (!ext) throw badRequest('Use a JPG, PNG or WebP photo, or a PDF');
  if (file.size > MAX_MB * 1024 * 1024) throw badRequest(`The file can be up to ${MAX_MB} MB`);
  if (file.size < 200) throw badRequest('That file looks empty');
  const key = `rx/${crypto.randomUUID()}.${ext}`;
  await env.MEDIA.put(key, file.stream(), { httpMetadata: { contentType: file.type } });
  return { key, type: file.type };
}

// A shopper uploads before checkout; the row only matters once an order claims it.
export async function createUpload(
  db,
  env,
  user,
  form,
  { source = 'online', branchId = null } = {},
) {
  const details = parseDetails({
    patientName: form.get('patientName'),
    patientPhone: form.get('patientPhone'),
    doctorName: form.get('doctorName'),
    doctorReg: form.get('doctorReg'),
  });
  const currentStoreFile = await storeFile(env, form.get('file'));
  const id = newId();
  const token = newId().replace(/-/g, '');
  await db.run(
    `INSERT INTO prescriptions (id, token, user_id, source, branch_id, patient_name, patient_phone, doctor_name, doctor_reg, file_key, file_type, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [
      id,
      token,
      user?.id || null,
      source,
      branchId,
      details.patient_name,
      details.patient_phone,
      details.doctor_name,
      details.doctor_reg,
      currentStoreFile.key,
      currentStoreFile.type,
      nowIso(),
    ],
  );
  return {
    id,
    token,
    status: 'pending',
    patient_name: details.patient_name,
    doctor_name: details.doctor_name,
  };
}

const usable = (response) =>
  response.status === 'approved' && response.valid_until && response.valid_until >= nowIso();
const pub = (slug) => ({
  id: slug.id,
  patient_name: slug.patient_name,
  doctor_name: slug.doctor_name,
  doctor_reg: slug.doctor_reg || null,
  status: slug.status,
  reject_reason: slug.reject_reason || null,
  valid_until: slug.valid_until || null,
  created_at: slug.created_at,
  source: slug.source,
  reviewer_name: slug.reviewer_name || null,
});

// A shopper's approved prescriptions that are still valid, for "use a saved prescription".
export async function mine(db, user) {
  const rows = await db.all(
    "SELECT * FROM prescriptions WHERE user_id = ? AND status = 'approved' AND valid_until >= ? ORDER BY created_at DESC LIMIT 20",
    [user.id, nowIso()],
  );
  return { items: rows.map(pub) };
}

// ---- attaching to an order -------------------------------------------------------------------------------------------------------
// refs: [{ id, token? }]. Returns the rows that may be used for this order, or throws.
async function resolveRefs(db, refs, user, { orderId = null } = {}) {
  if (!Array.isArray(refs) || !refs.length) return [];
  if (refs.length > MAX_FILES_PER_ORDER)
    throw badRequest(`You can attach up to ${MAX_FILES_PER_ORDER} prescriptions`);
  const out = [];
  for (const ref of refs) {
    if (!ref || typeof ref.id !== 'string')
      throw badRequest('One of the prescriptions is not valid. Please upload it again.');
    const row = await db.first('SELECT * FROM prescriptions WHERE id = ?', [ref.id]);
    const mineRow =
      row &&
      ((user && row.user_id === user.id) ||
        (typeof ref.token === 'string' && ref.token === row.token));
    if (!row || !mineRow)
      throw badRequest('One of the prescriptions is not valid. Please upload it again.');
    if (row.status === 'rejected')
      throw badRequest('That prescription was rejected. Please upload a new one.');
    if (row.status === 'approved' && !usable(row))
      throw badRequest('That prescription has expired. Please upload a new one.');
    if (row.status === 'pending') {
      const used = await db.first(
        'SELECT order_id FROM order_prescriptions WHERE prescription_id = ?',
        [row.id],
      );
      if (used && used.order_id !== orderId)
        throw badRequest('That prescription is already attached to another order.');
    }
    out.push(row);
  }
  return out;
}

// Called by order placement. items = priced lines (with product_id). Returns { rx: null } when nothing is needed.
export async function planForOrder(db, items, refs, user) {
  const flagged = await flaggedProducts(
    db,
    items.map((item) => item.product_id),
  );
  if (!flagged.length) return { required: false, statements: () => [], status: null };
  const rows = await resolveRefs(db, refs, user);
  if (!rows.length) {
    throw new HttpError(
      400,
      `${flagged.length === 1 ? `"${flagged[0].name}" needs` : 'Some items in your cart need'} a prescription. Upload a photo of it to continue.`,
      { code: 'rx_required', products: flagged.map((item) => item.name) },
    );
  }
  const status = rows.some(usable) ? 'approved' : 'pending';
  const now = nowIso();
  return {
    required: true,
    status,
    statements: (orderId) => [
      [
        'INSERT INTO order_rx (order_id, status, updated_at) VALUES (?, ?, ?)',
        [orderId, status, now],
      ],
      ...rows.map((row) => [
        'INSERT INTO order_prescriptions (order_id, prescription_id) VALUES (?, ?)',
        [orderId, row.id],
      ]),
      // a new upload now belongs to the person who is ordering
      ...rows
        .filter((row) => !row.user_id && user?.id)
        .map((row) => [
          'UPDATE prescriptions SET user_id = ? WHERE id = ? AND user_id IS NULL',
          [user.id, row.id],
        ]),
    ],
  };
}

// The prescription state of orders, for the order pages: { status, prescriptions: [...] }.
export async function forOrders(db, orderIds) {
  if (!orderIds.length) return new Map();
  const query = orderIds.map(() => '?').join(',');
  const [states, links] = await Promise.all([
    db
      .all(`SELECT order_id, status FROM order_rx WHERE order_id IN (${query})`, orderIds)
      .catch(() => []),
    db
      .all(
        `SELECT op.order_id, p.* FROM order_prescriptions op JOIN prescriptions p ON p.id = op.prescription_id WHERE op.order_id IN (${query}) ORDER BY p.created_at`,
        orderIds,
      )
      .catch(() => []),
  ]);
  const map = new Map(
    states.map((state) => [state.order_id, { status: state.status, prescriptions: [] }]),
  );
  for (const link of links) map.get(link.order_id)?.prescriptions.push(pub(link));
  return map;
}

// The shopper sends another prescription for an order whose first one was rejected (or is still waiting).
export async function attachToOrder(db, user, body = {}) {
  const number = typeof body.orderNumber === 'string' ? body.orderNumber.trim().toUpperCase() : '';
  const amount =
    number &&
    (await db.first('SELECT id, user_id, phone, status FROM orders WHERE UPPER(order_number) = ?', [
      number,
    ]));
  const digits = (text) => String(text || '').replace(/\D/g, '');
  const owns =
    amount &&
    ((user && amount.user_id === user.id) ||
      (digits(body.phone).length >= 7 &&
        digits(body.phone).slice(-9) === digits(amount.phone).slice(-9)));
  if (!owns) throw notFound('We could not find that order. Check the number and phone.');
  const state = await db.first('SELECT status FROM order_rx WHERE order_id = ?', [amount.id]);
  if (!state) throw badRequest('This order does not need a prescription.');
  if (['cancelled', 'returned', 'delivered'].includes(amount.status))
    throw badRequest('This order is closed.');
  if (state.status === 'approved')
    throw badRequest('The prescription for this order is already approved.');
  const rows = await resolveRefs(db, [body.prescription], user, { orderId: amount.id });
  if (!rows.length) throw badRequest('Attach a prescription');
  const row = rows[0];
  const status = usable(row) ? 'approved' : 'pending';
  await db.batch([
    [
      'INSERT INTO order_prescriptions (order_id, prescription_id) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM order_prescriptions WHERE order_id = ? AND prescription_id = ?)',
      [amount.id, row.id, amount.id, row.id],
    ],
    [
      'UPDATE order_rx SET status = ?, updated_at = ? WHERE order_id = ?',
      [status, nowIso(), amount.id],
    ],
  ]);
  return { status };
}

// ---- reviewing --------------------------------------------------------------------------------------------------------------------
async function recomputeOrders(db, prescriptionId) {
  const orders = await db.all(
    'SELECT order_id FROM order_prescriptions WHERE prescription_id = ?',
    [prescriptionId],
  );
  for (const { order_id } of orders) {
    const rows = await db.all(
      'SELECT p.status, p.valid_until FROM order_prescriptions op JOIN prescriptions p ON p.id = op.prescription_id WHERE op.order_id = ?',
      [order_id],
    );
    const status = rows.some(usable)
      ? 'approved'
      : rows.some((row) => row.status === 'pending')
        ? 'pending'
        : 'rejected';
    await db.run('UPDATE order_rx SET status = ?, updated_at = ? WHERE order_id = ?', [
      status,
      nowIso(),
      order_id,
    ]);
  }
}

export async function review(db, reviewer, id, body = {}) {
  const row = await db.first('SELECT * FROM prescriptions WHERE id = ?', [id]);
  if (!row) throw notFound('Prescription not found');
  if (row.status !== 'pending') throw conflict(`This prescription was already ${row.status}.`);
  const name =
    (await db.first('SELECT name FROM users WHERE id = ?', [reviewer.id]))?.name || 'Pharmacist';
  const now = nowIso();
  let res;
  if (body.decision === 'approve') {
    const days = body.validDays === undefined ? DEFAULT_VALID_DAYS : Number(body.validDays);
    if (!VALID_DAYS.includes(days)) throw badRequest(`Valid for ${VALID_DAYS.join(', ')} days`);
    const until = new Date(Date.now() + days * 86400000).toISOString();
    res = await db.run(
      "UPDATE prescriptions SET status = 'approved', reviewer_id = ?, reviewer_name = ?, reviewed_at = ?, valid_until = ?, reject_reason = NULL WHERE id = ? AND status = 'pending'",
      [reviewer.id, name, now, until, id],
    );
  } else if (body.decision === 'reject') {
    const reason = validate.text(body.reason, 'Reason', { min: 3, max: 300 });
    res = await db.run(
      "UPDATE prescriptions SET status = 'rejected', reviewer_id = ?, reviewer_name = ?, reviewed_at = ?, reject_reason = ? WHERE id = ? AND status = 'pending'",
      [reviewer.id, name, now, reason, id],
    );
  } else throw badRequest('Choose approve or reject');
  if (res?.changes === 0) throw conflict('Someone else just reviewed this prescription.');
  await recomputeOrders(db, id);
  return detail(db, id);
}

const ORDER_ITEMS_SQL =
  'SELECT oi.name, oi.size, oi.color, oi.extra, oi.qty, CASE WHEN oi.product_id IN (SELECT product_id FROM product_rx) THEN 1 ELSE 0 END AS rx FROM order_items oi WHERE oi.order_id = ?';
export async function detail(db, id) {
  const row = await db.first('SELECT * FROM prescriptions WHERE id = ?', [id]);
  if (!row) throw notFound('Prescription not found');
  const os = await db.all(
    'SELECT o.id, o.order_number, o.status, o.customer_name, o.phone, o.created_at, x.status AS rx_status FROM order_prescriptions op JOIN orders o ON o.id = op.order_id LEFT JOIN order_rx x ON x.order_id = o.id WHERE op.prescription_id = ? ORDER BY o.created_at DESC',
    [id],
  );
  for (const item of os)
    item.items = (await db.all(ORDER_ITEMS_SQL, [item.id])).map((entry) => ({
      ...entry,
      rx: !!Number(entry.rx),
      qty: Number(entry.qty),
    }));
  return {
    ...pub(row),
    patient_phone: row.patient_phone || null,
    file_type: row.file_type,
    orders: os,
  };
}

export async function queue(db, { status = 'pending', q: query = '', page = 1, limit = 20 } = {}) {
  if (!['pending', 'approved', 'rejected'].includes(status)) throw badRequest('Unknown status');
  const lim = Math.min(50, Math.max(1, Number(limit) || 20));
  const pg = Math.max(1, Number(page) || 1);
  const conds = [
    'p.status = ?',
    'EXISTS (SELECT 1 FROM order_prescriptions op WHERE op.prescription_id = p.id)',
  ];
  const params = [status];
  const term = String(query).trim().toLowerCase().replace(/[%_]/g, '');
  if (term) {
    conds.push(
      '(LOWER(p.patient_name) LIKE ? OR LOWER(p.doctor_name) LIKE ? OR EXISTS (SELECT 1 FROM order_prescriptions op JOIN orders o ON o.id = op.order_id WHERE op.prescription_id = p.id AND LOWER(o.order_number) LIKE ?))',
    );
    params.push(`%${term}%`, `%${term}%`, `%${term}%`);
  }
  const where = conds.join(' AND ');
  const rows = await db.all(
    `SELECT p.* FROM prescriptions p WHERE ${where} ORDER BY p.created_at ${status === 'pending' ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`,
    [...params, lim, (pg - 1) * lim],
  );
  const row = await db.first(
    `SELECT CAST(COUNT(*) AS INTEGER) AS n FROM prescriptions p WHERE ${where}`,
    params,
  );
  const counts = await db.all(
    'SELECT status, CAST(COUNT(*) AS INTEGER) AS n FROM prescriptions p WHERE EXISTS (SELECT 1 FROM order_prescriptions op WHERE op.prescription_id = p.id) GROUP BY status',
  );
  const items = [];
  for (const record of rows) {
    const os = await db.all(
      'SELECT o.order_number FROM order_prescriptions op JOIN orders o ON o.id = op.order_id WHERE op.prescription_id = ?',
      [record.id],
    );
    items.push({ ...pub(record), orders: os.map((item) => item.order_number) });
  }
  return {
    items,
    total: row.n,
    page: pg,
    limit: lim,
    counts: Object.fromEntries(
      ['pending', 'approved', 'rejected'].map((item) => [
        item,
        counts.find((count) => count.status === item)?.n || 0,
      ]),
    ),
  };
}

// Who may open the picture: pharmacists and the owner, the person who uploaded it (signed in), or whoever has its token.
export async function fileFor(db, env, user, id, token) {
  const row = await db.first('SELECT * FROM prescriptions WHERE id = ?', [id]);
  if (!row) throw notFound('Prescription not found');
  const staff = user && ['admin', 'pharmacist'].includes(user.role);
  const own = user && row.user_id === user.id;
  if (!staff && !own && !(typeof token === 'string' && token && token === row.token))
    throw notFound('Prescription not found');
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

// ---- the register ------------------------------------------------------------------------------------------------------------------
export async function register(db, { from, to, tz = 300 } = {}) {
  const ok = (data) =>
    /^\d{4}-\d{2}-\d{2}$/.test(data || '') && !Number.isNaN(Date.parse(`${data}T00:00:00Z`));
  const off = Math.max(-840, Math.min(840, Number(tz) || 0));
  const dayOf = (iso) => new Date(Date.parse(iso) + off * 60000).toISOString().slice(0, 10);
  const today = dayOf(nowIso());
  const currentFrom = ok(from) ? from : today;
  const text = ok(to) ? to : currentFrom;
  if (currentFrom > text) throw badRequest('The start date is after the end date');
  if ((Date.parse(text) - Date.parse(currentFrom)) / 86400000 > 366)
    throw badRequest('Choose at most one year at a time');
  const startOf = (data) => new Date(Date.parse(`${data}T00:00:00Z`) - off * 60000).toISOString();
  const start = startOf(currentFrom);
  const currentStart = startOf(
    new Date(Date.parse(`${text}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
  );
  const rows = await db.all(
    `SELECT o.created_at AS sold_at, o.order_number, o.status, f.method AS channel, p.patient_name, p.patient_phone, p.doctor_name, p.doctor_reg, p.reviewer_name, p.id AS rx_id,
            oi.name, oi.size, oi.color, oi.extra, oi.qty
     FROM order_prescriptions op JOIN prescriptions p ON p.id = op.prescription_id JOIN orders o ON o.id = op.order_id
     JOIN order_items oi ON oi.order_id = o.id LEFT JOIN order_fulfilment f ON f.order_id = o.id
     WHERE p.status = 'approved' AND o.status <> 'cancelled' AND o.created_at >= ? AND o.created_at < ?
       AND oi.product_id IN (SELECT product_id FROM product_rx)
     ORDER BY o.created_at, o.order_number`,
    [start, currentStart],
  );
  const optionText = (index) => optText(index, null, { sizeFirst: true });
  return {
    from: currentFrom,
    to: text,
    tz: off,
    rows: rows.map((row) => ({
      sold_at: row.sold_at,
      order_number: row.order_number,
      status: row.status,
      channel: row.channel === 'walkin' ? 'Counter' : 'Online',
      patient_name: row.patient_name,
      patient_phone: row.patient_phone || '',
      doctor_name: row.doctor_name,
      doctor_reg: row.doctor_reg || '',
      approved_by: row.reviewer_name || '',
      item: `${row.name}${optionText(row) ? ` (${optionText(row)})` : ''}`,
      qty: Number(row.qty),
    })),
  };
}

// ---- pharmacist logins (the owner manages them) ------------------------------------------------------------------------
const STAFF_SQL =
  'SELECT u.id, u.name, u.email, u.phone, u.created_at, s.license_no FROM rx_staff s JOIN users u ON u.id = s.user_id ORDER BY u.created_at';
export const listPharmacists = (db) => db.all(STAFF_SQL);
export async function createPharmacist(db, body = {}) {
  const data = {
    name: validate.text(body.name, 'Name', { max: 80 }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    passwordHash: await hashPassword(validate.password(body.password)),
    role: 'pharmacist',
  };
  const license =
    validate.text(body.licenseNo, 'Licence number', { max: 40, required: false }) || null;
  if (await users.findByEmail(db, data.email))
    throw conflict('An account with this email already exists. Use another email.');
  const { id, statement } = users.insertStatement(data);
  await db.batch([
    statement,
    ['INSERT INTO rx_staff (user_id, license_no) VALUES (?, ?)', [id, license]],
  ]);
  return (await listPharmacists(db)).find((item) => item.id === id);
}
async function staffRow(db, id) {
  if (!(await db.first('SELECT user_id FROM rx_staff WHERE user_id = ?', [id])))
    throw notFound('Pharmacist not found');
}
export async function updatePharmacist(db, id, body = {}) {
  await staffRow(db, id);
  if (body.name !== undefined)
    await db.run('UPDATE users SET name = ? WHERE id = ?', [
      validate.text(body.name, 'Name', { max: 80 }),
      id,
    ]);
  if (body.licenseNo !== undefined)
    await db.run('UPDATE rx_staff SET license_no = ? WHERE user_id = ?', [
      validate.text(body.licenseNo, 'Licence number', { max: 40, required: false }) || null,
      id,
    ]);
  return (await listPharmacists(db)).find((item) => item.id === id);
}
export async function removePharmacist(db, id) {
  await staffRow(db, id);
  await db.run('DELETE FROM users WHERE id = ?', [id]);
}
export async function resetPharmacistPassword(db, id, password) {
  await staffRow(db, id);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
    await hashPassword(validate.password(password)),
    id,
  ]);
}

export const requireReviewer = (user) => {
  if (!user || !['admin', 'pharmacist'].includes(user.role)) throw forbidden('Pharmacists only');
};

// At the till: find a saved, still valid prescription by patient name or phone.
export async function searchSaved(db, query) {
  const term = String(query || '')
    .trim()
    .toLowerCase()
    .replace(/[%_]/g, '');
  if (term.length < 2) return { items: [] };
  const rows = await db.all(
    "SELECT * FROM prescriptions WHERE status = 'approved' AND valid_until >= ? AND (LOWER(patient_name) LIKE ? OR LOWER(COALESCE(patient_phone, '')) LIKE ?) ORDER BY created_at DESC LIMIT 10",
    [nowIso(), `%${term}%`, `%${term}%`],
  );
  return { items: rows.map((row) => ({ ...pub(row), patient_phone: row.patient_phone || null })) };
}
