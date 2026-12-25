// The log of emails the shop sent.
import { newId, nowIso } from '../lib/ids.js';

export async function add(db, { template, to, subject, status, error }) {
  await db.run(
    'INSERT INTO email_log (id, template, to_email, subject, status, error, created_at) VALUES (?,?,?,?,?,?,?)',
    [
      newId(),
      template,
      to,
      String(subject || '').slice(0, 200),
      status,
      error ? String(error).slice(0, 300) : null,
      nowIso(),
    ],
  );
  // keep only the latest 200
  await db.run(
    'DELETE FROM email_log WHERE id NOT IN (SELECT id FROM email_log ORDER BY created_at DESC LIMIT 200)',
  );
}

export const recent = (db, limit = 50) =>
  db.all('SELECT * FROM email_log ORDER BY created_at DESC LIMIT ?', [limit]);
