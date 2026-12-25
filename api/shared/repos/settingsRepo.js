// The store settings as key/value rows.
import { cached } from '../lib/memo.js';

const DEFAULT_SETTINGS = {
  store_name: 'Moonloom',
  shipping_fee: '250',
  free_shipping_over: '5000',
  whatsapp: '',
  return_days: '7', // customers can ask for a return this many days after delivery (0 = no online returns)
  bank_name: '', // bank transfer: where to send the money and the receipt
  bank_title: '',
  bank_number: '',
  bank_iban: '',
  bank_branch: '',
  bank_other: '', // e.g. Easypaisa or JazzCash number
  receipt_whatsapp: '',
  receipt_email: '',
  site_config: '',
  email_config: '',
};

export async function getAll(db) {
  const rows = await cached(db, 'settings', () => db.all('SELECT key, value FROM settings'));
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of rows) merged[row.key] = row.value;
  return merged;
}

export async function setMany(db, values) {
  const entries = Object.entries(values).filter(([key]) => key in DEFAULT_SETTINGS);
  await db.batch(
    entries.map(([key, value]) => [
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [key, String(value)],
    ]),
  );
}
