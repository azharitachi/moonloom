// The paid extras the operator switches on per store: limits, branches, sales tax, FBR, the till, warehouses, prescriptions, integrations.
import { createHash, randomBytes } from 'node:crypto';
import * as migrations from '../migrations.mjs';
import { MENU_STOCK } from '../../../api/shared/services/restaurant/index.js';
import {
  connect,
  lit,
  readSubscription,
  queueWrites,
  withStatusPrefetched,
  LIMIT_KEYS,
  LIMIT_LABELS,
  limitValue,
  readLimits,
  readUsage,
  writeLimits,
  readFulfilment,
  readPos,
  writePos,
  readTeam,
  writeTeam,
  readFbr,
  writeFbr,
  readTax,
  writeTax,
  readWarehouses,
  writeWarehouses,
  readRx,
  readRestaurant,
  writeRestaurant,
  readAppointments,
  writeAppointments,
  writeRx,
  readSlots,
  writeSlots,
  readInbox,
  writeInbox,
  readWhatsapp,
  writeWhatsapp,
  addWhatsappCredits,
  UserError,
  readIntegrations,
  writeIntegrations,
  readRequestLimit,
  writeRequestLimit,
  COURIER_CHOICES,
  writeFulfilment,
} from '../subscription-core.mjs';
import { loadEnv } from '../envvars.mjs';
import {
  PROVINCES as TAX_PROVINCES,
  FEDERAL as TAX_FEDERAL,
  MODES as TAX_MODES,
} from '../../../api/shared/services/tax/index.js';
import { customerTarget, fail, noop } from './shared.mjs';
import { changeEnv } from './settings.mjs';

// ---- store limits: how many products, categories and promotions this store may have (0 = unlimited) -----------------------------
// Kept in the store's own database (table store_limits), where the app can only read them: nobody with the admin login can raise them.
// Opens a store for a change. One call fetches everything we need to read (see withStatusPrefetched); only an older store that is
// missing tables also runs the migration. The changes themselves are queued and sent together, so a change costs about three
// wrangler starts instead of twenty.
async function openForChange(rec) {
  const conn = await connect(customerTarget(rec));
  let db = await withStatusPrefetched(conn);
  if (db === conn) {
    await readSubscription(conn);
    await migrations.migrate(conn);
    db = await withStatusPrefetched(conn);
  }
  await readSubscription(db);
  return { conn, db };
}

export async function changeLimits(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readLimits(db);
    const next = { ...(before || {}) };
    for (const limitKey of LIMIT_KEYS) {
      const currentLimitValue = limitValue(options[limitKey], LIMIT_LABELS[limitKey]);
      if (currentLimitValue !== null) next[limitKey] = currentLimitValue;
    }
    const variants = limitValue(options.maxVariants, 'variants per product');
    if (variants !== null) next.maxVariants = variants;
    for (const limitKey of LIMIT_KEYS)
      if (next[limitKey] === undefined)
        fail(`Set the ${LIMIT_LABELS[limitKey]} limit too (a number, or "unlimited").`);
    const usage = await readUsage(db);
    await writeLimits(currentQueueWrites, next);
    const reqBefore = await readRequestLimit(db);
    const rv =
      options.maxRequestsPerDay === undefined || options.maxRequestsPerDay === ''
        ? null
        : limitValue(options.maxRequestsPerDay, 'requests per day');
    const reqMax = rv === null ? reqBefore.max : rv;
    if (rv !== null) await writeRequestLimit(currentQueueWrites, reqMax);
    const word = (number) => (number ? String(number) : 'unlimited');
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'limits', NULL, ${lit(`products ${word(next.maxProducts)}, categories ${word(next.maxCategories)}, promotions ${word(next.maxPromotions)}, requests per day ${word(reqMax)}`)});`,
    );
    await currentQueueWrites.flush();
    const over = LIMIT_KEYS.filter(
      (limitKey) =>
        next[limitKey] &&
        usage &&
        usage[
          { maxProducts: 'products', maxCategories: 'categories', maxPromotions: 'promotions' }[
            limitKey
          ]
        ] > next[limitKey],
    );
    log(
      `Limits saved.${over.length ? ` Note: the store already has more ${over.map((item) => LIMIT_LABELS[item]).join(' and ')} than the new limit. Nothing is removed; it just cannot add more until it is under the limit.` : ''}`,
    );
    return { before, after: { ...next, maxRequestsPerDay: reqMax }, usage };
  } finally {
    await conn.close();
  }
}

// ---- branches: switch physical stores on or off for a store, and how many it may have ----------------------------------------------
// Off (the default) = an online-only store, exactly as before. Turning it off never deletes branches or orders; the shop just
// stops asking delivery or pickup. Only you can change it, from here: the table is read-only for the app.
export async function changeBranches(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readFulfilment(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const mv =
      options.max === undefined || options.max === '' ? null : limitValue(options.max, 'branches');
    const next = { enabled, max: mv === null ? before.max : mv };
    await writeFulfilment(currentQueueWrites, next);
    const used = (await readUsage(db))?.branches ?? 0;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'branches', NULL, ${lit(`branches ${enabled ? `on, up to ${next.max || 'unlimited'}` : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `Branches are on${next.max ? ` (up to ${next.max})` : ' (no limit)'}. The store now asks delivery or pickup at checkout once it has a branch.${used > next.max && next.max ? ` Note: it already has ${used} branches; it cannot add more.` : ''}`
        : 'Branches are off. The store is online only again (existing branches and orders are kept).',
    );
    return { before, after: next, used };
  } finally {
    await conn.close();
  }
}

// ---- sales tax: none, federal (FBR, goods) or provincial (services, by province). The owner can then change the rate in the admin. ----
export const taxChoices = () => ({
  federal: TAX_FEDERAL,
  provinces: Object.entries(TAX_PROVINCES).map(([id, value]) => ({ id, ...value })),
});

// Works out the setting to save from what was asked and what the store has now. Shared by onboarding and "change tax".
export function taxFrom(options = {}, before = { mode: 'none' }) {
  const mode =
    options.mode === undefined || options.mode === ''
      ? before.mode || 'none'
      : String(options.mode);
  if (!TAX_MODES.includes(mode)) fail('Sales tax must be none, federal or provincial.');
  if (mode === 'none') return { ...before, mode: 'none', province: null, rate: 0 };
  let province = null;
  if (mode === 'provincial') {
    province =
      options.province === undefined || options.province === ''
        ? before.province
        : String(options.province);
    if (!province || !TAX_PROVINCES[province])
      fail(`Choose the province: ${Object.keys(TAX_PROVINCES).join(', ')}.`);
  }
  const standard = (mode === 'federal' ? TAX_FEDERAL : TAX_PROVINCES[province]).rate;
  const moved = mode !== before.mode || province !== (before.province || null);
  let rate = moved ? standard : before.rate;
  if (options.rate !== undefined && options.rate !== '') {
    rate = Number(options.rate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) fail('The rate must be between 0 and 50.');
  }
  const flag = (value, data) =>
    value === undefined ? data : !!value && value !== 'false' && value !== 'off';
  return {
    mode,
    province,
    rate,
    includes: flag(options.includes, before.includes ?? true),
    taxShipping: flag(options.taxShipping, before.taxShipping ?? false),
    registrationNo: options.registrationNo ?? before.registrationNo ?? '',
    businessName: options.businessName ?? before.businessName ?? '',
  };
}

export async function changeTax(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readTax(db);
    const next = taxFrom(options, before);
    if (next.mode === 'provincial' && (await readFbr(db)).enabled)
      fail(
        'FBR invoicing is on for this store. It is for federal sales tax, so turn FBR off before choosing provincial tax.',
      );
    await writeTax(currentQueueWrites, next);
    const what =
      next.mode === 'none'
        ? 'off'
        : next.mode === 'federal'
          ? `federal ${next.rate}%`
          : `provincial, ${TAX_PROVINCES[next.province].name} ${next.rate}%`;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'tax', NULL, ${lit(`sales tax ${what}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      next.mode === 'none'
        ? 'Sales tax is off. Orders already taxed keep their tax.'
        : `Sales tax is on: ${what}, prices ${next.includes ? 'include' : 'exclude'} tax. The owner can adjust the rate and enter the registration number under Admin → Sales tax. Rates change with each Finance Act, so confirm ${next.rate}% with the tax authority.`,
    );
    return { before, after: next };
  } finally {
    await conn.close();
  }
}

// ---- Pakistan FBR digital invoicing: needs the till. Tokens go to the store's secret settings (never into the database). ----------
export const fbrTokens = (rec) => {
  const { secrets } = loadEnv(rec.slug);
  return { sandbox: !!secrets.FBR_SANDBOX_TOKEN, production: !!secrets.FBR_PRODUCTION_TOKEN };
};

export async function changeFbr(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readFbr(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const mode =
      options.mode === undefined || options.mode === '' ? before.mode : String(options.mode);
    if (!['mock', 'sandbox', 'production'].includes(mode))
      fail('Mode must be mock, sandbox or production.');
    if (enabled && (await readTax(db)).mode === 'provincial')
      fail(
        'This store charges provincial sales tax, which is reported to the provincial authority. FBR invoicing is for federal sales tax: set the store to federal or no tax first.',
      );
    const pos = await readPos(db);
    if (enabled && !pos.enabled)
      fail('FBR invoicing is for the till. Turn on the till for this store first.');
    const changes = [];
    if (options.sandboxToken)
      changes.push({
        name: 'FBR_SANDBOX_TOKEN',
        value: String(options.sandboxToken),
        secret: true,
      });
    if (options.productionToken)
      changes.push({
        name: 'FBR_PRODUCTION_TOKEN',
        value: String(options.productionToken),
        secret: true,
      });
    if (options.removeSandboxToken)
      changes.push({ name: 'FBR_SANDBOX_TOKEN', value: null, secret: true });
    if (options.removeProductionToken)
      changes.push({ name: 'FBR_PRODUCTION_TOKEN', value: null, secret: true });
    const tokens = { ...fbrTokens(rec) };
    if (changes.length) {
      await changeEnv(rec, changes, log);
      Object.assign(tokens, fbrTokens(rec));
    }
    if (enabled && mode === 'sandbox' && !tokens.sandbox)
      log(
        'Note: no sandbox token is saved yet. Sales are marked not sent until you add one and press Send again in Admin → FBR.',
      );
    if (enabled && mode === 'production' && !tokens.production)
      log(
        'Note: no production token is saved yet. Sales are marked not sent until you add one and press Send again in Admin → FBR.',
      );
    let { fee } = before;
    if (options.fee !== undefined && options.fee !== '') {
      fee = Number(options.fee);
      if (!Number.isInteger(fee) || fee < 0 || fee > 1000)
        fail('The fee must be a whole number of rupees, 0 to 1000.');
    }
    const next = { enabled, mode, fee };
    await writeFbr(currentQueueWrites, next);
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'fbr', NULL, ${lit(`FBR ${enabled ? `on (${mode}), fee Rs. ${fee}` : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `FBR invoicing is on in ${mode} mode. The owner enters the business NTN and each branch's point-of-sale ID under Admin → FBR.`
        : 'FBR invoicing is off. Invoices already sent are kept.',
    );
    return { before, after: next, tokens };
  } finally {
    await conn.close();
  }
}

// ---- the team: staff logins for the admin. Any store may have it. Turning it off keeps the staff; their logins just stop working. ----
export async function changeTeam(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readTeam(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const mv =
      options.max === undefined || options.max === '' ? null : limitValue(options.max, 'staff');
    const next = { enabled, max: mv === null ? before.max : mv };
    await writeTeam(currentQueueWrites, next);
    const used = (await readUsage(db))?.staff ?? 0;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'team', NULL, ${lit(`team ${enabled ? `on, up to ${next.max || 'unlimited'} staff` : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `The team is on${next.max ? ` (up to ${next.max} staff)` : ' (no limit on staff)'}. The owner adds staff under Admin → Team.${used > next.max && next.max ? ` Note: it already has ${used} staff; it cannot add more.` : ''}`
        : 'The team is off. Staff logins stop working (staff and their permissions are kept).',
    );
    return { before, after: next, used };
  } finally {
    await conn.close();
  }
}

// ---- the till (POS): needs branches. Turning it off keeps cashiers, shifts and sales; the till screens just stop working. -----
export async function changePos(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readPos(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const branches = await readFulfilment(db);
    if (enabled && !branches.enabled)
      fail('The till needs branches. Turn on branches for this store first.');
    const mv =
      options.max === undefined || options.max === '' ? null : limitValue(options.max, 'cashiers');
    const next = { enabled, max: mv === null ? before.max : mv };
    await writePos(currentQueueWrites, next);
    const used = (await readUsage(db))?.cashiers ?? 0;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'pos', NULL, ${lit(`till ${enabled ? `on, up to ${next.max || 'unlimited'} cashiers` : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `The till is on${next.max ? ` (up to ${next.max} cashiers)` : ' (no limit on cashiers)'}. The owner adds cashier logins under Admin → POS.${used > next.max && next.max ? ` Note: it already has ${used} cashiers; it cannot add more.` : ''}`
        : 'The till is off. Cashier logins stop working (cashiers, shifts and sales are kept).',
    );
    return { before, after: next, used };
  } finally {
    await conn.close();
  }
}

// ---- warehouses + the stock ledger: need branches. Turning it off keeps warehouses, batches and the movement history; stock typing comes back. ----
export async function changeWarehouses(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readWarehouses(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const branches = await readFulfilment(db);
    if (enabled && !branches.enabled)
      fail('Warehouses need branches. Turn on branches for this store first.');
    const mv =
      options.max === undefined || options.max === ''
        ? null
        : limitValue(options.max, 'warehouses');
    const next = { enabled, max: mv === null ? before.max : mv };
    await writeWarehouses(currentQueueWrites, next);
    const used = (await readUsage(db))?.warehouses ?? 0;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'warehouses', NULL, ${lit(`warehouses ${enabled ? `on, up to ${next.max || 'unlimited'}` : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `Warehouses are on${next.max ? ` (up to ${next.max})` : ' (no limit)'}. Stock now changes only through receiving, transfers, write-offs and counts. The owner adds warehouses under Admin → Warehouses.${used > next.max && next.max ? ` Note: it already has ${used} warehouses; it cannot add more.` : ''}`
        : 'Warehouses are off. Warehouses, batches and the history are kept; branch stock can be typed in again.',
    );
    return { before, after: next, used };
  } finally {
    await conn.close();
  }
}

// ---- pharmacy prescriptions: independent of branches. Turning it off keeps prescriptions and pharmacists; the flags just stop counting. ----
export async function changeRx(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readRx(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    await writeRx(currentQueueWrites, { enabled });
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'rx', NULL, ${lit(`prescriptions ${enabled ? 'on' : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? 'Prescriptions are on. The owner flags products under Admin → Products and adds pharmacists under Admin → Prescriptions.'
        : 'Prescriptions are off. Existing prescriptions and pharmacists are kept; product flags stop applying.',
    );
    return { before, after: { enabled } };
  } finally {
    await conn.close();
  }
}

// ---- restaurant: a menu instead of stock. Turning it on makes every item that has stock "available"; items at 0 stay "not available". ----
export async function changeRestaurant(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readRestaurant(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    await writeRestaurant(currentQueueWrites, { enabled });
    if (enabled && !before.enabled)
      await currentQueueWrites.exec(
        `UPDATE product_variants SET stock = ${MENU_STOCK} WHERE stock > 0;`,
      );
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'restaurant', NULL, ${lit(`restaurant ${enabled ? 'on' : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? 'Restaurant is on. Items are available or not available instead of having stock; the store uses Admin → Menu to mark what has run out and to open or close the kitchen.'
        : 'Restaurant is off. Menu items keep a fixed high stock until the store counts them again; set real stock under Admin → Products.',
    );
    return { before, after: { enabled } };
  } finally {
    await conn.close();
  }
}

// ---- open the store's admin as its admin: a one-time code (valid two minutes) the store swaps for a login ----
// The code itself is never stored, only its hash. The browser gets it in the address "#" part, which is never sent to a server.
export async function openAsAdmin(rec, by = 'support') {
  const conn = await connect(customerTarget(rec));
  try {
    return await openAsAdminOn(conn, rec, by);
  } finally {
    await conn.close();
  }
}
export async function openAsAdminOn(conn, rec, by = 'support') {
  // Starting wrangler takes seconds, so everything goes in ONE call: make sure the table is there, clear old codes, store the new
  // code for the store's admin (the one named on the customer record when there are several), and read it back to be sure.
  const code = randomBytes(24).toString('hex');
  const hash = createHash('sha256').update(code).digest('hex');
  const label = `Support: ${String(by).slice(0, 60)}`;
  const now = new Date();
  const answers = await conn.rowsMany([
    `CREATE TABLE IF NOT EXISTS impersonation_codes (code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, by_label TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT)`,
    `DELETE FROM impersonation_codes WHERE expires_at < ${lit(new Date(now.getTime() - 86400000).toISOString())}`,
    `INSERT INTO impersonation_codes (code_hash, user_id, by_label, expires_at) SELECT ${lit(hash)}, id, ${lit(label)}, ${lit(new Date(now.getTime() + 120000).toISOString())} FROM users WHERE role = 'admin' ORDER BY CASE WHEN lower(email) = ${lit(String(rec.adminEmail || '').toLowerCase())} THEN 0 ELSE 1 END, created_at LIMIT 1`,
    `SELECT code_hash FROM impersonation_codes WHERE code_hash = ${lit(hash)}`,
  ]);
  if (!answers[3].length) fail('This store has no admin login yet.');
  return { code, by: label };
}

// ---- time slots: the shopper picks a delivery or pickup time. Turning it off keeps the store's weekly setup and bookings. ----
export async function changeSlots(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readSlots(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    await writeSlots(currentQueueWrites, { enabled });
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'slots', NULL, ${lit(`time slots ${enabled ? 'on' : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? 'Time slots are on. The store sets its weekly windows under Admin → Time slots; shoppers see them once there is at least one.'
        : 'Time slots are off. The weekly setup and booked orders are kept; Time slots disappear from the admin and the checkout.',
    );
    return { before, after: { enabled } };
  } finally {
    await conn.close();
  }
}

// ---- WhatsApp order messages: switched on per store; the store pays for credits (one credit = one message) that carry over month to month. ----
export async function changeWhatsapp(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readWhatsapp(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    await writeWhatsapp(currentQueueWrites, { enabled, tag: rec.slug });
    let added = 0;
    if (options.credits !== undefined && options.credits !== '' && options.credits !== null) {
      added = Math.floor(Number(options.credits));
      if (!Number.isFinite(added) || added < 1 || added > 1000000)
        throw new UserError('Credits must be a whole number from 1 to 1,000,000.');
      const paid = options.paid === undefined || options.paid === '' ? null : Number(options.paid);
      if (paid !== null && (!Number.isFinite(paid) || paid < 0))
        throw new UserError('The amount paid does not look right.');
      await addWhatsappCredits(currentQueueWrites, {
        id: randomBytes(8).toString('hex'),
        credits: added,
        paid,
        note: String(options.note || '').slice(0, 200),
      });
    }
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'whatsapp', NULL, ${lit(added ? `whatsapp credits +${added}` : `whatsapp ${enabled ? 'on' : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      added
        ? `Added ${added} WhatsApp credits.`
        : enabled
          ? 'WhatsApp messages are on. The store tops up credits and chooses what to send under Admin → WhatsApp.'
          : 'WhatsApp messages are off. Credits and the message log are kept; the page disappears and no messages go out.',
    );
    return { before, after: await readWhatsapp(db) };
  } finally {
    await conn.close();
  }
}

// ---- messages between shoppers and staff (the Inbox). Turning it off keeps the conversations; they just stop being reachable. ----
export async function changeInbox(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readInbox(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    const retentionDays =
      options.retentionDays === undefined || options.retentionDays === ''
        ? before.retentionDays
        : Number(options.retentionDays);
    if (!Number.isFinite(retentionDays) || retentionDays < 0 || retentionDays > 365)
      throw new UserError('Keep closed conversations for 0 to 365 days.');
    const auto = { ...before.auto };
    for (const key of ['order', 'product', 'other'])
      if (options.auto && options.auto[key] !== undefined) {
        auto[key] = String(options.auto[key] || '').trim();
        if (auto[key].length > 1500)
          throw new UserError('An automatic reply can be up to 1,500 characters.');
      }
    await writeInbox(currentQueueWrites, { enabled, retentionDays, auto });
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'inbox', NULL, ${lit(`messages ${enabled ? 'on' : 'off'}, closed conversations kept ${retentionDays} days`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? `Messages are on. Shoppers write from their account; staff answer under Admin → Messages. Closed conversations are deleted after ${retentionDays} day${retentionDays === 1 ? '' : 's'}.`
        : 'Messages are off. Existing conversations are kept; nobody can reach them until it is switched on again.',
    );
    return { before, after: { enabled, retentionDays, auto } };
  } finally {
    await conn.close();
  }
}

// ---- integrations: couriers (booked through PostEx / TCS / Leopards, or by hand) and online payments (JazzCash) ----
const truthy = (value) => !!value && value !== 'false' && value !== 'off' && value !== '0';

const listOf = (params) =>
  (Array.isArray(params) ? params : String(params || '').split(','))
    .map((item) => String(item).trim().toLowerCase())
    .filter(Boolean);

// What to save, from what was asked (anything not mentioned stays as it is).
export function integrationsFrom(item, before) {
  const couriers = item.couriers === undefined ? before.couriers : truthy(item.couriers);
  let { allowed } = before;
  if (item.courierList !== undefined) {
    allowed = listOf(item.courierList);
    const bad = allowed.filter((entry) => !COURIER_CHOICES.includes(entry));
    if (bad.length)
      fail(`Unknown courier: ${bad.join(', ')}. Choose from ${COURIER_CHOICES.join(', ')}.`);
  }
  if (couriers && !allowed.length)
    fail('Choose at least one courier, or switch courier booking off to use the manual list.');
  return {
    couriers,
    allowed,
    payments: item.payments === undefined ? before.payments : truthy(item.payments),
  };
}

export async function changeIntegrations(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readIntegrations(db);
    const next = integrationsFrom(options, before);
    await writeIntegrations(currentQueueWrites, next);
    const note = `couriers ${next.couriers ? `on (${next.allowed.join(', ')})` : 'manual'}, online payments ${next.payments ? 'on' : 'off'}`;
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'integrations', NULL, ${lit(note)});`,
    );
    await currentQueueWrites.flush();
    log(
      `${next.couriers ? `Couriers are on: ${next.allowed.join(', ')}. The owner and branch managers get the Couriers module and book parcels from the order.` : 'Couriers are manual: staff pick a courier from the Pakistan list, type the tracking id and move the status by hand.'} ${next.payments ? 'Online payments are on: the owner connects JazzCash under Admin → Payments.' : 'Online payments are off.'}`,
    );
    return { before, after: next };
  } finally {
    await conn.close();
  }
}

export async function history(rec) {
  const db = await connect(customerTarget(rec));
  try {
    return await historyOn(db);
  } finally {
    await db.close();
  }
}
// one question, one wrangler start; a store that has no log table yet simply has no history
export async function historyOn(db) {
  try {
    return await db.rows(
      'SELECT at, action, expires_at, note FROM subscription_log ORDER BY at DESC LIMIT 500',
    );
  } catch (error) {
    if (/no such table|does not exist/i.test(String(error.message))) return [];
    throw error;
  }
}

// ---- appointments: services booked at a time with a person. Nothing is lost when it is turned off: the people, hours and bookings stay. ----
export async function changeAppointments(rec, options = {}, log = noop) {
  const { conn, db } = await openForChange(rec);
  const currentQueueWrites = queueWrites(db);
  try {
    const before = await readAppointments(db);
    const enabled =
      options.enabled === undefined
        ? before.enabled
        : !!options.enabled && options.enabled !== 'false' && options.enabled !== 'off';
    await writeAppointments(currentQueueWrites, { enabled });
    await currentQueueWrites.exec(
      `INSERT INTO subscription_log (id, at, action, expires_at, note) VALUES (${lit(randomBytes(8).toString('hex'))}, ${lit(new Date().toISOString())}, 'appointments', NULL, ${lit(`appointments ${enabled ? 'on' : 'off'}`)});`,
    );
    await currentQueueWrites.flush();
    log(
      enabled
        ? 'Appointments are on. The store adds its people, hours and services under Admin → Team and services, and customers book at /book.'
        : 'Appointments are off. Customers can no longer book; the people, hours and existing bookings are kept.',
    );
    return { before, after: { enabled } };
  } finally {
    await conn.close();
  }
}
