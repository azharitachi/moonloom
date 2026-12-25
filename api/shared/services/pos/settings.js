// Till settings (receipt paper, header and footer) and the manager PIN that approves discounts and refunds.
import { badRequest, HttpError } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { PAPERS, PIN_TRIES, PIN_WINDOW_MS, cleanText } from './shared.js';

// ---- settings and the manager PIN -------------------------------------------------------------------------------------------------
export async function getSettings(db) {
  const result =
    (await db.first(
      'SELECT manager_pin_hash, receipt_header, receipt_footer, paper, max_discount_pct FROM pos_settings WHERE id = 1',
    )) || {};
  return {
    paper: result.paper || '80mm',
    max_discount_pct: result.max_discount_pct == null ? 100 : Number(result.max_discount_pct),
    receipt_header: result.receipt_header || '',
    receipt_footer: result.receipt_footer || '',
    has_pin: !!result.manager_pin_hash,
    _hash: result.manager_pin_hash || null,
  };
}

const publicSettings = ({ _hash, ...text }) => text;

export async function saveSettings(db, body = {}) {
  const cur = await getSettings(db);
  const paper = body.paper === undefined ? cur.paper : body.paper;
  if (!PAPERS.includes(paper)) throw badRequest('Paper must be 58mm, 80mm or A4');
  const header =
    body.receipt_header === undefined
      ? cur.receipt_header
      : cleanText(body.receipt_header, 'Receipt header', { max: 300 });
  const footer =
    body.receipt_footer === undefined
      ? cur.receipt_footer
      : cleanText(body.receipt_footer, 'Receipt footer', { max: 300 });
  const maxPct =
    body.max_discount_pct === undefined ? cur.max_discount_pct : Number(body.max_discount_pct);
  if (!Number.isInteger(maxPct) || maxPct < 0 || maxPct > 100)
    throw badRequest('The discount limit must be a whole number from 0 to 100');
  let hash = cur._hash;
  if (body.clearPin) hash = null;
  if (body.managerPin !== undefined && body.managerPin !== '' && body.managerPin !== null) {
    if (!/^\d{4,8}$/.test(String(body.managerPin)))
      throw badRequest('The manager PIN must be 4 to 8 digits');
    hash = await hashPassword(String(body.managerPin));
  }
  await db.run(
    `INSERT INTO pos_settings (id, manager_pin_hash, receipt_header, receipt_footer, paper, max_discount_pct, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET manager_pin_hash = excluded.manager_pin_hash, receipt_header = excluded.receipt_header, receipt_footer = excluded.receipt_footer, paper = excluded.paper, max_discount_pct = excluded.max_discount_pct, updated_at = excluded.updated_at`,
    [hash, header || null, footer || null, paper, maxPct, nowIso()],
  );
  return publicSettings(await getSettings(db));
}

// Returns true when the PIN is right. Five wrong tries lock the cashier out for 15 minutes.
export async function checkPin(db, cashier, pin, reason) {
  const err = (msg, code) => new HttpError(403, msg, { code, reason });
  const settings = await getSettings(db);
  if (!settings._hash)
    throw err('No manager PIN is set up yet. Ask the owner to set one.', 'no_pin');
  const row = await db.first('SELECT n, last_at FROM pos_pin_fails WHERE cashier_id = ?', [
    cashier.id,
  ]);
  if (row && Number(row.n) >= PIN_TRIES && Date.now() - Date.parse(row.last_at) < PIN_WINDOW_MS)
    throw err('Too many wrong PINs. Try again in 15 minutes.', 'pin_locked');
  if (typeof pin !== 'string' && typeof pin !== 'number')
    throw err('Enter the manager PIN', 'needs_manager');
  if (await verifyPassword(String(pin), settings._hash)) {
    if (row) await db.run('DELETE FROM pos_pin_fails WHERE cashier_id = ?', [cashier.id]);
    return true;
  }
  const fresh = row && Date.now() - Date.parse(row.last_at) < PIN_WINDOW_MS ? Number(row.n) + 1 : 1;
  await db.run(
    `INSERT INTO pos_pin_fails (cashier_id, n, last_at) VALUES (?, ?, ?) ON CONFLICT (cashier_id) DO UPDATE SET n = excluded.n, last_at = excluded.last_at`,
    [cashier.id, fresh, nowIso()],
  );
  throw err(
    fresh >= PIN_TRIES
      ? 'Too many wrong PINs. Try again in 15 minutes.'
      : 'The manager PIN is not correct',
    fresh >= PIN_TRIES ? 'pin_locked' : 'bad_pin',
  );
}

export const needsManager = (reason, message) =>
  new HttpError(403, message, { code: 'needs_manager', reason });
