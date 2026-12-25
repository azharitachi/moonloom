// Is the team feature on for this store, and what may this staff member do. Checked on every request, so revoking someone
// (or switching the feature off) takes effect at once.
import { forbidden } from '../../lib/http.js';
import { clean } from '../../lib/permissions.js';

export async function getTeamMode(db) {
  let row = null;
  try {
    row = await db.first('SELECT team_enabled, max_staff FROM store_team WHERE id = 1');
  } catch {
    /* table not created yet */
  }
  return { enabled: !!Number(row?.team_enabled), max: Number(row?.max_staff) || 0 };
}

const parse = (text) => {
  try {
    return JSON.parse(text || '[]');
  } catch {
    return [];
  }
};

// The signed-in staff member's permissions, or an error that says why they may not continue.
export async function permissionsOf(db, user) {
  if (!(await getTeamMode(db)).enabled)
    throw forbidden('Team logins are not turned on for this store.');
  const row = await db.first('SELECT permissions, revoked_at FROM team_members WHERE user_id = ?', [
    user.id,
  ]);
  if (!row) throw forbidden('This login is not part of the team any more.');
  if (row.revoked_at) throw forbidden('Your access has been removed. Ask the owner.');
  return clean(parse(row.permissions));
}
