// Authority settings: the switch and mode, and the outlet credentials the business got from the authority.
// Everything the owner types is checked here before it is saved.
import { badRequest, notFound } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { log } from '../../lib/log.js';
import { getConfig as getTax } from '../tax/index.js';
import { MODES, MOCK_POS } from './common.js';
import { hint, open, seal } from './crypto.js';
import { authorityOf } from './registry.js';

// eslint-disable-next-line no-control-regex
const NO_CONTROL = /[\u0000-\u001f\u007f]/;
const text = (value, name, max) => {
  if (value != null && typeof value !== 'string' && typeof value !== 'number')
    throw badRequest(`${name} must be text`);
  const content = value == null ? '' : String(value).trim();
  if (content.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  if (NO_CONTROL.test(content)) throw badRequest(`${name} has characters that are not allowed`);
  return content;
};
const flag = (value, name) => {
  if (typeof value !== 'boolean') throw badRequest(`${name} must be true or false`);
  return value;
};

export async function getStore(db) {
  let result = null;
  try {
    result = await db.first('SELECT * FROM store_authority WHERE id = 1');
  } catch {
    /* table not created yet */
  }
  const tax = await getTax(db);
  const authority = authorityOf(tax);
  return {
    // on only while the store charges that province's tax: changing the tax setting in the Console switches this off by itself
    enabled: !!Number(result?.enabled) && !!authority,
    switchedOn: !!Number(result?.enabled),
    mode: MODES.includes(result?.mode) ? result.mode : 'mock',
    mock_down: !!Number(result?.mock_down),
    pct_code: result?.pct_code || '',
    authority,
    tax,
  };
}
export async function requireAuthority(db) {
  const store = await getStore(db);
  if (!store.authority) throw notFound('This store does not report to a provincial authority.');
  return store;
}

export async function saveSettings(db, env, body = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw badRequest('The request could not be read');
  const cur = await requireAuthority(db);
  const { authority } = cur;
  const mode = body.mode === undefined ? cur.mode : body.mode;
  if (!MODES.includes(mode)) throw badRequest('Mode must be mock, sandbox or production');
  let pct = cur.pct_code;
  if (body.pct_code !== undefined) {
    pct = text(body.pct_code, 'PCT code', 20);
    if (pct && !/^\d{4}(\.?\d{4})?$/.test(pct))
      throw badRequest('A PCT code looks like 9801.1000 (8 digits)');
  }
  const enabled = body.enabled === undefined ? cur.switchedOn : flag(body.enabled, 'enabled');
  const down = body.mock_down === undefined ? cur.mock_down : flag(body.mock_down, 'mock_down');

  if (enabled) {
    if (!cur.tax.registrationNo)
      throw badRequest('Enter the sales tax registration number under Admin → Sales tax first.');
    if (mode !== 'mock') {
      const currentCredsFor = await credsFor(db, env, '', mode);
      const missing = [];
      if (!currentCredsFor.pos_id) missing.push('the POS ID');
      if (authority.needsUsername && !currentCredsFor.username) missing.push('the user name');
      if (!currentCredsFor.secret) missing.push(`the ${authority.secretLabel.toLowerCase()}`);
      if (missing.length)
        throw badRequest(
          `Add ${missing.join(', ')} for the ${mode === 'production' ? 'live' : 'test'} service under Setup first.`,
        );
      if (authority.needsPct && !pct)
        throw badRequest(`${authority.short} needs a PCT code for the items you sell.`);
    }
  }
  await db.run(
    `INSERT INTO store_authority (id, enabled, mode, pct_code, mock_down, updated_at) VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled, mode = excluded.mode, pct_code = excluded.pct_code,
       mock_down = excluded.mock_down, updated_at = excluded.updated_at`,
    [enabled ? 1 : 0, mode, pct || null, down ? 1 : 0, nowIso()],
  );
  log.info('authority.settings', { authority: authority.code, enabled, mode, mock_down: down });
}

// ---- outlets ----------------------------------------------------------------------------------------------------------------------------
export async function outlets(db, env) {
  const [branches, rows] = await Promise.all([
    db
      .all('SELECT id, name, city, is_active FROM branches ORDER BY sort_order, name')
      .catch(() => []),
    db.all('SELECT * FROM authority_pos').catch(() => []),
  ]);
  const by = new Map(rows.map((row) => [row.branch_id, row]));
  const one = async (id, name, extra = {}) => {
    const result = by.get(id) || {};
    const [content, item] = await Promise.all([
      open(env, result.secret_sandbox),
      open(env, result.secret_production),
    ]);
    return {
      branch_id: id,
      name,
      pos_id: result.pos_id || '',
      username: result.username || '',
      // a credential that can no longer be read (the store secret changed) shows as not set, so the owner enters it again
      sandbox: { set: !!content, hint: hint(content) },
      production: { set: !!item, hint: hint(item) },
      ...extra,
    };
  };
  const out = [await one('', 'Store default', { is_default: true })];
  for (const branch of branches)
    out.push(
      await one(branch.id, branch.name, { city: branch.city, active: !!Number(branch.is_active) }),
    );
  return out;
}

export async function saveOutlet(db, env, branchId, body = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    throw badRequest('The request could not be read');
  const { authority: value } = await requireAuthority(db);
  const id = branchId === 'default' ? '' : String(branchId);
  if (id && !(await db.first('SELECT id FROM branches WHERE id = ?', [id])))
    throw notFound('Branch not found');
  const cur = (await db.first('SELECT * FROM authority_pos WHERE branch_id = ?', [id])) || {};

  const pos = body.pos_id === undefined ? cur.pos_id || '' : text(body.pos_id, 'POS ID', 40);
  if (pos && body.pos_id !== undefined) {
    const why = value.checkPosId(pos);
    if (why) throw badRequest(why);
  }
  const user =
    body.username === undefined ? cur.username || '' : text(body.username, 'User name', 80);
  const next = { sandbox: cur.secret_sandbox || null, production: cur.secret_production || null };
  for (const item of ['sandbox', 'production']) {
    const other = body[`secret_${item}`];
    if (other === null || other === false)
      next[item] = null; // cleared
    else if (other !== undefined && other !== '') {
      const content = text(other, `The ${value.secretLabel.toLowerCase()}`, 400);
      if (content.length < 4)
        throw badRequest(`The ${value.secretLabel.toLowerCase()} looks too short`);
      if (/\s/.test(content))
        throw badRequest(`The ${value.secretLabel.toLowerCase()} must not contain spaces`);
      next[item] = await seal(env, content);
    }
  }
  if (!pos && !user && !next.sandbox && !next.production) {
    await db.run('DELETE FROM authority_pos WHERE branch_id = ?', [id]);
  } else {
    await db.run(
      `INSERT INTO authority_pos (branch_id, pos_id, username, secret_sandbox, secret_production, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (branch_id) DO UPDATE SET pos_id = excluded.pos_id, username = excluded.username,
         secret_sandbox = excluded.secret_sandbox, secret_production = excluded.secret_production, updated_at = excluded.updated_at`,
      [id, pos || null, user || null, next.sandbox, next.production, nowIso()],
    );
  }
  log.info('authority.outlet_saved', {
    authority: value.code,
    branch: id || 'default',
    pos_id: pos,
  });
}

// What a sale from this branch is sent with: the branch's own details if it has a POS ID of its own, else the store default.
export async function credsFor(db, env, branchId, mode) {
  if (mode === 'mock') return { pos_id: MOCK_POS, username: 'mock', secret: 'mock', mock: true };
  const rows = await db.all("SELECT * FROM authority_pos WHERE branch_id = ? OR branch_id = ''", [
    branchId || '',
  ]);
  const own = branchId ? rows.find((row) => row.branch_id === branchId && row.pos_id) : null;
  const src = own || rows.find((row) => row.branch_id === '') || {};
  return {
    pos_id: src.pos_id || '',
    username: src.username || '',
    secret: await open(env, mode === 'production' ? src.secret_production : src.secret_sandbox),
    mock: false,
  };
}
