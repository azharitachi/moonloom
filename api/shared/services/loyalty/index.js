// Loyalty points. Customers earn points on what they pay for goods and spend them as a discount, online and at the till.
//   - A member is whoever holds points: a website account, a customer the till registered by phone number, or both.
//   - Every change of a balance is a line in loyalty_ledger; loyalty_orders remembers what points did on one order, so a
//     cancel or a refund takes back exactly its share.
//   - Delivery and the FBR fee never earn points and are never paid with points.
import { failIf } from '../../db/guard.js';
import { badRequest, notFound } from '../../lib/http.js';
import { newId, nowIso } from '../../lib/ids.js';

const MAX_POINTS = 10_000_000;
const KINDS = {
  earn: 'Earned',
  redeem: 'Used',
  undo_earn: 'Taken back (order cancelled or refunded)',
  undo_redeem: 'Returned (order cancelled or refunded)',
  expire: 'Expired',
  adjust: 'Changed by the shop',
};
export const KIND_LABEL = KINDS;

// ---- rules --------------------------------------------------------------------------------------------------------------------
const DEFAULTS = {
  enabled: 0,
  earn_spend: 100,
  redeem_points: 100,
  redeem_value: 50,
  min_redeem: 100,
  max_pct: 50,
  expire_months: 0,
};

export async function getConfig(db) {
  const row = await db.first('SELECT * FROM store_loyalty WHERE id = 1');
  const object = { ...DEFAULTS, ...(row || {}) };
  return {
    enabled: !!Number(object.enabled),
    earn_spend: Number(object.earn_spend),
    redeem_points: Number(object.redeem_points),
    redeem_value: Number(object.redeem_value),
    min_redeem: Number(object.min_redeem),
    max_pct: Number(object.max_pct),
    expire_months: Number(object.expire_months),
  };
}

const whole = (value, name, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw badRequest(`${name} must be a whole number from ${min} to ${max}`);
  return number;
};

export async function saveConfig(db, body = {}) {
  const object = {
    enabled: body.enabled ? 1 : 0,
    earn_spend: whole(body.earn_spend, 'Spend per point', 1, 1_000_000),
    redeem_points: whole(body.redeem_points, 'Points', 1, 1_000_000),
    redeem_value: whole(body.redeem_value, 'Rupees off', 1, 1_000_000),
    min_redeem: whole(body.min_redeem, 'Fewest points to use', 1, 1_000_000),
    max_pct: whole(body.max_pct, 'Most of the bill', 1, 100),
    expire_months: whole(body.expire_months, 'Expiry', 0, 120),
  };
  await db.run(
    `INSERT INTO store_loyalty (id, enabled, earn_spend, redeem_points, redeem_value, min_redeem, max_pct, expire_months, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET enabled = excluded.enabled, earn_spend = excluded.earn_spend, redeem_points = excluded.redeem_points,
       redeem_value = excluded.redeem_value, min_redeem = excluded.min_redeem, max_pct = excluded.max_pct,
       expire_months = excluded.expire_months, updated_at = excluded.updated_at`,
    [
      object.enabled,
      object.earn_spend,
      object.redeem_points,
      object.redeem_value,
      object.min_redeem,
      object.max_pct,
      object.expire_months,
      nowIso(),
    ],
  );
  return getConfig(db);
}

// What the shop front and the till need to show the rules.
export const rulesOf = (cfg) => ({
  enabled: cfg.enabled,
  earn_spend: cfg.earn_spend,
  redeem_points: cfg.redeem_points,
  redeem_value: cfg.redeem_value,
  min_redeem: cfg.min_redeem,
  max_pct: cfg.max_pct,
  expire_months: cfg.expire_months,
});

// ---- arithmetic ---------------------------------------------------------------------------------------------------------------
export const earnFor = (cfg, base) =>
  cfg.enabled && base > 0 ? Math.floor(base / cfg.earn_spend) : 0;

export const worth = (cfg, points) => Math.floor((points * cfg.redeem_value) / cfg.redeem_points);

// The most points a member can put on a bill of `base` rupees (the goods, after every other discount).
export function maxUsable(cfg, balance, base) {
  if (!cfg.enabled || balance < cfg.min_redeem || base <= 0) return 0;
  const cap = Math.floor((base * cfg.max_pct) / 100); // rupees points may pay
  const byBalance = worth(cfg, balance);
  const rupees = Math.min(cap, byBalance);
  if (rupees <= 0) return 0;
  const pts = Math.ceil((rupees * cfg.redeem_points) / cfg.redeem_value);
  const used = Math.min(pts, balance);
  return used < cfg.min_redeem ? 0 : used;
}

// Checks the points a customer wants to use and turns them into rupees. Points that would be wasted by rounding are not taken.
export function priceRedeem(cfg, member, points, base) {
  const want = Number(points) || 0;
  if (!want) return { points: 0, discount: 0 };
  if (!cfg.enabled) throw badRequest('Loyalty points are not available');
  if (!Number.isInteger(want) || want < 0 || want > MAX_POINTS)
    throw badRequest('Points must be a whole number');
  if (!member || member.balance < want) throw badRequest(`You have ${member?.balance || 0} points`);
  if (want < cfg.min_redeem) throw badRequest(`Use at least ${cfg.min_redeem} points at a time`);
  const cap = Math.floor((base * cfg.max_pct) / 100);
  const discount = worth(cfg, want);
  if (discount > cap)
    throw badRequest(
      `Points can pay up to ${cfg.max_pct}% of the bill (Rs. ${cap}). Use fewer points.`,
    );
  const used = Math.ceil((discount * cfg.redeem_points) / cfg.redeem_value);
  if (discount <= 0) throw badRequest('Those points are not worth anything yet');
  return { points: Math.min(used, want), discount };
}

// ---- phone numbers and members ------------------------------------------------------------------------------------------------
// 0300 1234567, +92 300 1234567 and 923001234567 are the same person.
export function normPhone(raw) {
  let text = String(raw || '').replace(/\D/g, '');
  if (text.startsWith('0092')) text = text.slice(2);
  if (text.startsWith('92') && text.length === 12) text = `0${text.slice(2)}`;
  else if (text.length === 10 && text.startsWith('3')) text = `0${text}`;
  return text.length >= 7 && text.length <= 15 ? text : '';
}

const rowOf = (result) =>
  result && {
    ...result,
    balance: Number(result.balance),
    has_account: !!result.user_id,
    user_id: result.user_id || null,
  };

// Points of someone who has not used the shop for `expire_months` are gone. Done when the balance is looked at.
async function sweep(db, match, cfg) {
  if (!match || !cfg.expire_months || match.balance <= 0) return match;
  const cut = new Date();
  cut.setMonth(cut.getMonth() - cfg.expire_months);
  if (match.last_activity >= cut.toISOString()) return match;
  const now = nowIso();
  await db.batch([
    ['UPDATE loyalty_members SET balance = balance - ? WHERE id = ?', [match.balance, match.id]],
    [
      `INSERT INTO loyalty_ledger (id, member_id, kind, points, note, created_at) VALUES (?, ?, 'expire', ?, ?, ?)`,
      [newId(), match.id, -match.balance, `No activity for ${cfg.expire_months} months`, now],
    ],
  ]);
  return { ...match, balance: 0 };
}

export async function memberByPhone(db, phone, cfg) {
  const currentPhone = normPhone(phone);
  if (!currentPhone) return null;
  const row = rowOf(
    await db.first('SELECT * FROM loyalty_members WHERE phone = ?', [currentPhone]),
  );
  return sweep(db, row, cfg || (await getConfig(db)));
}

async function memberById(db, id, cfg) {
  const row = rowOf(await db.first('SELECT * FROM loyalty_members WHERE id = ?', [id]));
  return sweep(db, row, cfg || (await getConfig(db)));
}

// The member of a website account. The first time, it is made, or joined to the till member with the same phone number.
export async function memberForUser(db, user, { phone, create = true } = {}, cfg) {
  if (!user?.id) return null;
  cfg = cfg || (await getConfig(db));
  const row = rowOf(await db.first('SELECT * FROM loyalty_members WHERE user_id = ?', [user.id]));
  if (row) return sweep(db, row, cfg);
  const currentPhone = normPhone(phone || user.phone);
  if (currentPhone) {
    const byPhone = rowOf(
      await db.first('SELECT * FROM loyalty_members WHERE phone = ?', [currentPhone]),
    );
    if (byPhone && !byPhone.user_id) {
      await db.run('UPDATE loyalty_members SET user_id = ? WHERE id = ?', [user.id, byPhone.id]);
      return sweep(db, { ...byPhone, user_id: user.id, has_account: true }, cfg);
    }
  }
  if (!create) return null;
  const id = newId();
  const now = nowIso();
  const taken = currentPhone
    ? await db.first('SELECT 1 AS x FROM loyalty_members WHERE phone = ?', [currentPhone])
    : null;
  await db.run(
    'INSERT INTO loyalty_members (id, phone, name, user_id, balance, last_activity, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    [id, currentPhone && !taken ? currentPhone : null, user.name || 'Customer', user.id, now, now],
  );
  return {
    id,
    phone: currentPhone && !taken ? currentPhone : null,
    name: user.name,
    user_id: user.id,
    balance: 0,
    last_activity: now,
    has_account: true,
  };
}

// The till: a phone number is the member. Made on the spot the first time it is used.
export async function memberForPhone(db, phone, name, { create = true } = {}, cfg) {
  const currentPhone = normPhone(phone);
  if (!currentPhone) return null;
  const currentMemberByPhone = await memberByPhone(db, currentPhone, cfg);
  if (currentMemberByPhone) return currentMemberByPhone;
  if (!create) return null;
  const id = newId();
  const now = nowIso();
  try {
    await db.run(
      'INSERT INTO loyalty_members (id, phone, name, user_id, balance, last_activity, created_at) VALUES (?, ?, ?, NULL, 0, ?, ?)',
      [
        id,
        currentPhone,
        String(name || '')
          .trim()
          .slice(0, 100) || 'Customer',
        now,
        now,
      ],
    );
  } catch {
    return memberByPhone(db, currentPhone, cfg); // two tills registered the same number at once
  }
  return {
    id,
    phone: currentPhone,
    name: name || 'Customer',
    user_id: null,
    balance: 0,
    last_activity: now,
    has_account: false,
  };
}

// ---- statements that go into the order's own batch ------------------------------------------------------------------------------
const post = (
  memberId,
  kind,
  points,
  { orderId = null, note = null, by = null, touch = true } = {},
) => [
  [
    `UPDATE loyalty_members SET balance = balance + ?${touch ? ', last_activity = ?' : ''} WHERE id = ?`,
    touch ? [points, nowIso(), memberId] : [points, memberId],
  ],
  [
    'INSERT INTO loyalty_ledger (id, member_id, kind, points, order_id, note, by_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [newId(), memberId, kind, points, orderId, note, by, nowIso()],
  ],
];

// Points for a new sale: what was used (checked once more inside the batch) and what was earned.
export function saleStatements({ memberId, orderId, base, earned, used, discount, by }) {
  return [
    ...(used > 0
      ? failIf('EXISTS (SELECT 1 FROM loyalty_members WHERE id = ? AND balance < ?)', [
          memberId,
          used,
        ])
      : []),
    [
      'INSERT INTO loyalty_orders (order_id, member_id, base, earned, used, discount) VALUES (?, ?, ?, ?, ?, ?)',
      [orderId, memberId, base, earned, used, discount],
    ],
    ...(used > 0
      ? post(memberId, 'redeem', -used, { orderId, note: `Rs. ${discount} off`, by })
      : []),
    ...(earned > 0 ? post(memberId, 'earn', earned, { orderId, by }) : []),
  ];
}

// A cancel or a refund gives back its share: `fraction` is 0..1 of the goods, 1 = the whole order. Earned points are taken
// back and the points that were used come back, in the same share. Can be called again after more refunds.
export async function undoStatements(db, orderId, fraction, by = null) {
  const lo = await db.first('SELECT * FROM loyalty_orders WHERE order_id = ?', [orderId]);
  if (!lo) return [];
  const max = Math.max(0, Math.min(1, Number(fraction) || 0));
  const share = (number) => (max >= 1 ? number : Math.floor(number * max));
  const dEarn = share(Number(lo.earned)) - Number(lo.undone_earned);
  const dUsed = share(Number(lo.used)) - Number(lo.undone_used);
  const out = [];
  if (dEarn > 0)
    out.push(...post(lo.member_id, 'undo_earn', -dEarn, { orderId, by, touch: false }));
  if (dUsed > 0)
    out.push(...post(lo.member_id, 'undo_redeem', dUsed, { orderId, by, touch: false }));
  if (dEarn > 0 || dUsed > 0)
    out.push([
      'UPDATE loyalty_orders SET undone_earned = undone_earned + ?, undone_used = undone_used + ? WHERE order_id = ?',
      [Math.max(0, dEarn), Math.max(0, dUsed), orderId],
    ]);
  return out;
}

// Till refunds are in money: the share is what has been paid back out of what was paid for the goods.
export async function undoByMoney(db, orderId, refundedTotal, allBack, by = null) {
  const lo = await db.first('SELECT base FROM loyalty_orders WHERE order_id = ?', [orderId]);
  if (!lo) return [];
  const base = Number(lo.base);
  return undoStatements(db, orderId, allBack || base <= 0 ? 1 : refundedTotal / base, by);
}

// What the receipt prints about points.
export async function receiptBlock(db, orderId) {
  const row = await db.first(
    `SELECT lo.earned, lo.used, lo.discount, m.name, m.balance FROM loyalty_orders lo JOIN loyalty_members m ON m.id = lo.member_id WHERE lo.order_id = ?`,
    [orderId],
  );
  return row
    ? {
        name: row.name,
        earned: Number(row.earned),
        used: Number(row.used),
        discount: Number(row.discount),
        balance: Number(row.balance),
      }
    : null;
}

// A cancelled order is opened again: the points count again.
export async function redoStatements(db, orderId) {
  const lo = await db.first('SELECT * FROM loyalty_orders WHERE order_id = ?', [orderId]);
  if (!lo || (!Number(lo.undone_earned) && !Number(lo.undone_used))) return [];
  return [
    ...(Number(lo.undone_earned) > 0
      ? post(lo.member_id, 'earn', Number(lo.undone_earned), { orderId, note: 'Order re-opened' })
      : []),
    ...(Number(lo.undone_used) > 0
      ? post(lo.member_id, 'redeem', -Number(lo.undone_used), { orderId, note: 'Order re-opened' })
      : []),
    ['UPDATE loyalty_orders SET undone_earned = 0, undone_used = 0 WHERE order_id = ?', [orderId]],
  ];
}

// ---- what the screens read ----------------------------------------------------------------------------------------------------
async function historyOf(db, memberId, limit = 30) {
  const rows = await db.all(
    `SELECT l.id, l.kind, l.points, l.note, l.by_name, l.created_at, o.order_number
     FROM loyalty_ledger l LEFT JOIN orders o ON o.id = l.order_id
     WHERE l.member_id = ? ORDER BY l.created_at DESC, l.id DESC LIMIT ?`,
    [memberId, limit],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    label: KINDS[row.kind] || row.kind,
    points: Number(row.points),
    note: row.note || null,
    by: row.by_name || null,
    order_number: row.order_number || null,
    at: row.created_at,
  }));
}

// What a logged-in customer sees about their points.
export async function accountView(db, user) {
  const cfg = await getConfig(db);
  if (!cfg.enabled) return { enabled: false };
  const item =
    (await db.first('SELECT id, name, phone FROM users WHERE id = ?', [user.id])) || user;
  const currentMemberForUser = await memberForUser(db, item, {}, cfg);
  return {
    enabled: true,
    rules: rulesOf(cfg),
    balance: currentMemberForUser?.balance || 0,
    history: currentMemberForUser ? await historyOf(db, currentMemberForUser.id, 30) : [],
  };
}

// The till: look a customer up by phone before the sale. Nothing is made until the sale is paid.
export async function tillLookup(db, phone) {
  const cfg = await getConfig(db);
  if (!cfg.enabled) return { enabled: false };
  const currentPhone = normPhone(phone);
  if (!currentPhone) return { enabled: true, rules: rulesOf(cfg), phone: '', member: null };
  const currentMemberByPhone = await memberByPhone(db, currentPhone, cfg);
  return {
    enabled: true,
    rules: rulesOf(cfg),
    phone: currentPhone,
    member: currentMemberByPhone
      ? {
          id: currentMemberByPhone.id,
          name: currentMemberByPhone.name,
          balance: currentMemberByPhone.balance,
        }
      : null,
  };
}

// ---- owner's side -------------------------------------------------------------------------------------------------------------
export async function listMembers(db, { q: query = '', page = 1, limit = 25 } = {}) {
  const like = `%${String(query).trim().toLowerCase()}%`;
  const where = query ? 'WHERE LOWER(name) LIKE ? OR phone LIKE ?' : '';
  const params = query ? [like, like] : [];
  const [rows, total, sums] = await Promise.all([
    db.all(
      `SELECT id, name, phone, user_id, balance, last_activity, created_at FROM loyalty_members ${where}
       ORDER BY balance DESC, name LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    ),
    db.first(`SELECT COUNT(*) AS n FROM loyalty_members ${where}`, params),
    db.first(
      'SELECT COUNT(*) AS members, COALESCE(SUM(balance), 0) AS points FROM loyalty_members',
    ),
  ]);
  return {
    items: rows.map((row) => ({
      ...row,
      balance: Number(row.balance),
      has_account: !!row.user_id,
    })),
    total: Number(total?.n) || 0,
    members: Number(sums?.members) || 0,
    points_outstanding: Number(sums?.points) || 0,
  };
}

export async function memberDetail(db, id) {
  const currentMemberById = await memberById(db, id);
  if (!currentMemberById) throw notFound('Member not found');
  return { member: currentMemberById, history: await historyOf(db, id, 100) };
}

// The owner corrects a balance by hand (a goodwill gift, a mistake). A note is required.
export async function adjust(db, id, points, note, by) {
  const currentMemberById = await memberById(db, id);
  if (!currentMemberById) throw notFound('Member not found');
  const number = Number(points);
  if (!Number.isInteger(number) || number === 0 || Math.abs(number) > MAX_POINTS)
    throw badRequest('Enter the points to add or remove, as a whole number');
  const why = String(note || '')
    .trim()
    .slice(0, 200);
  if (why.length < 2) throw badRequest('Say why the points are being changed');
  if (currentMemberById.balance + number < 0)
    throw badRequest(`This member only has ${currentMemberById.balance} points`);
  await db.batch(post(id, 'adjust', number, { note: why, by, touch: false }));
  return memberDetail(db, id);
}
