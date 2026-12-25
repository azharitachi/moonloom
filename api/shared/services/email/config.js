// Reads and saves the email settings.
import * as settings from '../../repos/settingsRepo.js';
import { DEFAULT_EMAIL } from './defaults.js';
import { sanitizeEmail } from './sanitize.js';

export async function getEmailConfig(db) {
  const raw = (await settings.getAll(db)).email_config;
  try {
    return sanitizeEmail(raw ? JSON.parse(raw) : DEFAULT_EMAIL);
  } catch {
    return sanitizeEmail(DEFAULT_EMAIL);
  }
}

export async function saveEmailConfig(db, input) {
  const config = sanitizeEmail(input);
  await settings.setMany(db, { email_config: JSON.stringify(config) });
  return config;
}
