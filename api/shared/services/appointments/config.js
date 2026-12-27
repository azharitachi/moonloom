// The appointments switch (set by the service provider in the Console) and the store's own rules for bookings.
import { nowIso } from '../../lib/ids.js';
import { badRequest, notFound } from '../../lib/http.js';
import { localNow } from './time.js';

export const DEFAULTS = {
  enabled: false,
  providerWord: 'Stylist',
  timezone: 'Asia/Karachi',
  stepMinutes: 30,
  leadMinutes: 120,
  daysAhead: 30,
  cancelHours: 4,
  lateFeePercent: 0,
  noShowFeePercent: 0,
  remindEmail: false,
  remindWhatsapp: false,
  remindHours: 24,
  placeNote: '',
  servicesOnly: false,
};

export async function getConfig(db) {
  const row = await db.first('SELECT * FROM store_appointments WHERE id = 1').catch(() => null); // table missing = not updated yet
  if (!row) return { ...DEFAULTS };
  return {
    enabled: !!Number(row.enabled),
    providerWord: row.provider_word || DEFAULTS.providerWord,
    timezone: row.timezone || DEFAULTS.timezone,
    stepMinutes: Number(row.step_minutes) || DEFAULTS.stepMinutes,
    leadMinutes: Number(row.lead_minutes),
    daysAhead: Number(row.days_ahead) || DEFAULTS.daysAhead,
    cancelHours: Number(row.cancel_hours),
    lateFeePercent: Number(row.late_fee_percent) || 0,
    noShowFeePercent: Number(row.no_show_fee_percent) || 0,
    remindEmail: !!Number(row.remind_email),
    remindWhatsapp: !!Number(row.remind_whatsapp),
    remindHours: Number(row.remind_hours) || DEFAULTS.remindHours,
    placeNote: row.place_note || '',
    servicesOnly: !!Number(row.services_only),
  };
}

// Ordinary orders are refused while the shop only takes bookings (bookings themselves do not come through the order route).
export async function assertShopOpen(db) {
  const config = await getConfig(db);
  if (config.enabled && config.servicesOnly)
    throw badRequest('This store only takes bookings. Please book an appointment.');
}

export async function requireEnabled(db) {
  const config = await getConfig(db);
  if (!config.enabled) throw notFound('Appointments are not switched on for this store');
  return config;
}

const whole = (value, name, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max)
    throw badRequest(`${name} must be a whole number from ${min} to ${max}`);
  return number;
};

// The store's own rules. Whatever is not sent stays as it was.
export async function saveConfig(db, body = {}) {
  const config = await requireEnabled(db);
  const pick = (key, fallback) => (body[key] === undefined ? fallback : body[key]);
  const timezone = String(pick('timezone', config.timezone));
  try {
    localNow(timezone);
  } catch {
    throw badRequest('That time zone is not known. Use a name like Asia/Karachi.');
  }
  const word = String(pick('providerWord', config.providerWord)).trim();
  if (!word || word.length > 24) throw badRequest('Say what you call them, in up to 24 letters');
  const step = whole(pick('stepMinutes', config.stepMinutes), 'Start times', 5, 120);
  if (![5, 10, 15, 20, 30, 45, 60, 90, 120].includes(step))
    throw badRequest('Start times can be every 5, 10, 15, 20, 30, 45, 60, 90 or 120 minutes');
  const next = {
    providerWord: word,
    timezone,
    stepMinutes: step,
    leadMinutes: whole(pick('leadMinutes', config.leadMinutes), 'Notice needed', 0, 14 * 24 * 60),
    daysAhead: whole(pick('daysAhead', config.daysAhead), 'Days ahead', 1, 180),
    cancelHours: whole(pick('cancelHours', config.cancelHours), 'Free cancellation', 0, 14 * 24),
    lateFeePercent: whole(pick('lateFeePercent', config.lateFeePercent), 'Late fee', 0, 100),
    noShowFeePercent: whole(
      pick('noShowFeePercent', config.noShowFeePercent),
      'No-show fee',
      0,
      100,
    ),
    remindEmail: pick('remindEmail', config.remindEmail) === true,
    remindWhatsapp: pick('remindWhatsapp', config.remindWhatsapp) === true,
    remindHours: whole(pick('remindHours', config.remindHours), 'Reminder time', 1, 7 * 24),
    servicesOnly: pick('servicesOnly', config.servicesOnly) === true,
    placeNote: String(pick('placeNote', config.placeNote) || '')
      .trim()
      .slice(0, 300),
  };
  await db.run(
    `UPDATE store_appointments SET provider_word = ?, timezone = ?, step_minutes = ?, lead_minutes = ?, days_ahead = ?,
       cancel_hours = ?, late_fee_percent = ?, no_show_fee_percent = ?, remind_email = ?, remind_whatsapp = ?, remind_hours = ?,
       services_only = ?, place_note = ?, updated_at = ? WHERE id = 1`,
    [
      next.providerWord,
      next.timezone,
      next.stepMinutes,
      next.leadMinutes,
      next.daysAhead,
      next.cancelHours,
      next.lateFeePercent,
      next.noShowFeePercent,
      next.remindEmail ? 1 : 0,
      next.remindWhatsapp ? 1 : 0,
      next.remindHours,
      next.servicesOnly ? 1 : 0,
      next.placeNote || null,
      nowIso(),
    ],
  );
  return { ...config, ...next };
}
