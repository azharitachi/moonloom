// The owner's side of the team: add a staff member, change what they may do, revoke or remove them.
import { badRequest, conflict, notFound, HttpError } from '../../../shared/lib/http.js';
import { newId, nowIso } from '../../../shared/lib/ids.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { hashPassword } from '../../../shared/lib/password.js';
import { clean } from '../../../shared/lib/permissions.js';
import * as validate from '../../../shared/lib/validate.js';
import * as users from '../../../shared/repos/userRepo.js';
import { issue } from '../../../shared/services/accounts/passwordReset.js';
import { getTeamMode } from '../../../shared/services/team/access.js';

const INVITE_MS = 48 * 60 * 60 * 1000; // an invitation works for 48 hours; a new one can be sent once it has run out

const SELECT = `SELECT u.id, u.name, u.email, u.phone, u.created_at, t.permissions, t.revoked_at, t.invited_at, t.accepted_at,
    (SELECT 1 FROM password_resets r WHERE r.user_id = u.id AND r.used_at IS NULL AND r.expires_at > ? LIMIT 1) AS invite_open,
    (SELECT 1 FROM password_resets r WHERE r.user_id = u.id AND r.used_at IS NOT NULL LIMIT 1) AS password_chosen
  FROM team_members t JOIN users u ON u.id = t.user_id`;

const statusOf = (row) => {
  if (row.revoked_at) return 'revoked';
  if (row.accepted_at) return 'active';
  return row.invite_open ? 'invited' : 'expired'; // invited: link still works · expired: never used, a new one may be sent
};
const shape = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  created_at: row.created_at,
  invited_at: row.invited_at,
  revoked: !!row.revoked_at,
  revoked_at: row.revoked_at,
  // "invited" = has not chosen a password yet
  status: statusOf(row),
  permissions: clean(JSON.parse(row.permissions || '[]')),
});

export const list = async (db) =>
  (await db.all(`${SELECT} ORDER BY u.created_at`, [nowIso()])).map(shape);

async function one(db, id) {
  const row = await db.first(`${SELECT} WHERE u.id = ?`, [nowIso(), id]);
  if (!row) throw notFound('Staff member not found');
  return shape(row);
}

const limitError = (max) =>
  new HttpError(
    403,
    `Your plan allows ${max} staff member${max === 1 ? '' : 's'}. Remove someone, or contact support to raise the limit.`,
    { code: 'limit_reached', kind: 'staff', limit: max },
  );
const count = async (db) =>
  Number((await db.first('SELECT COUNT(*) AS n FROM team_members'))?.n || 0);

// Adds the login and returns the one-time link to email. Nobody ever sees or chooses the person's password but the person.
export async function add(db, body = {}) {
  const mode = await getTeamMode(db);
  const data = {
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    // not a password anyone knows: the person chooses theirs from the emailed link
    passwordHash: await hashPassword(`${newId()}${newId()}`),
    role: 'staff',
  };
  if (await users.findByEmail(db, data.email))
    throw conflict('An account with this email already exists. Use another email.');
  if (mode.max > 0 && (await count(db)) >= mode.max) throw limitError(mode.max);
  const { id, statement } = users.insertStatement(data);
  await db.batch([
    statement,
    [
      'INSERT INTO team_members (user_id, permissions, invited_at) VALUES (?, ?, ?)',
      [id, JSON.stringify(clean(body.permissions)), nowIso()],
    ],
  ]);
  if (mode.max > 0 && (await count(db)) > mode.max) {
    await db.run('DELETE FROM users WHERE id = ?', [id]); // two people added at the same moment: the newest is taken back
    throw limitError(mode.max);
  }
  return { member: await one(db, id), token: await issue(db, id, INVITE_MS) };
}

export async function setPermissions(db, id, body = {}) {
  await one(db, id);
  if (!Array.isArray(body.permissions)) throw badRequest('Choose what this person may do');
  await db.run('UPDATE team_members SET permissions = ? WHERE user_id = ?', [
    JSON.stringify(clean(body.permissions)),
    id,
  ]);
  return one(db, id);
}

export async function revoke(db, id) {
  await one(db, id);
  await db.run('UPDATE team_members SET revoked_at = ? WHERE user_id = ?', [nowIso(), id]);
  return one(db, id);
}

export async function restore(db, id) {
  await one(db, id);
  await db.run('UPDATE team_members SET revoked_at = NULL WHERE user_id = ?', [id]);
  return one(db, id);
}

// Deletes the login for good. (Revoking keeps the person on the list so access can be given back.)
export async function remove(db, id) {
  await one(db, id);
  await db.run('DELETE FROM users WHERE id = ? AND role = ?', [id, 'staff']);
}

// A new invitation link (the old ones stop working).
export async function reinvite(db, id) {
  const member = await one(db, id);
  if (member.revoked)
    throw badRequest('Give this person access again before sending a new invitation.');
  if (member.status === 'active') throw badRequest('This person already chose a password.');
  if (member.status === 'invited')
    throw badRequest(
      'The last invitation still works for 48 hours after it was sent. You can send a new one when it has expired.',
    );
  return { member, token: await issue(db, id, INVITE_MS) };
}
