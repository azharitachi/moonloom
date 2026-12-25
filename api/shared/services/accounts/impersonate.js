// "Sign in as": the store owner can work as any of their own people (to see what they see, or to fix something for them), and the
// service provider's staff can open the store as its admin. The login that results is a normal login for that person with one extra
// claim, "imp", saying who is really behind it. It cannot start another sign-in as someone else, and cannot change the person's
// own account details (password, email).
import { forbidden, notFound, unauthorized } from '../../lib/http.js';
import { signJwt } from '../../lib/jwt.js';
import { STAFF_IDLE_SECONDS } from '../../lib/session.js';
import { getMode } from '../fulfilment/index.js';
import { getPosMode } from '../pos/access.js';
import { getRxMode } from '../rx/index.js';
import { getTeamMode, permissionsOf } from '../team/access.js';
import { publicUser } from './auth.js';

export const KINDS = [
  { role: 'staff', label: 'Team members' },
  { role: 'branch', label: 'Branch managers' },
  { role: 'warehouse', label: 'Warehouse managers' },
  { role: 'cashier', label: 'Cashiers' },
  { role: 'pharmacist', label: 'Pharmacists' },
];

// Which kinds of people exist in this store right now: each one only when its feature is switched on.
async function enabledRoles(db) {
  const branches = (await getMode(db)).enabled;
  return {
    staff: (await getTeamMode(db)).enabled,
    branch: branches,
    warehouse: branches,
    cashier: (await getPosMode(db)).enabled,
    pharmacist: (await getRxMode(db)).enabled,
  };
}

// Everyone the owner may sign in as, grouped for the screen.
export async function targets(db) {
  const on = await enabledRoles(db);
  const rows = await db.all(
    `SELECT u.id, u.name, u.email, u.role,
            CASE u.role
              WHEN 'branch' THEN (SELECT b.name FROM branch_staff s JOIN branches b ON b.id = s.branch_id WHERE s.user_id = u.id)
              WHEN 'warehouse' THEN (SELECT w.name FROM warehouse_staff s JOIN warehouses w ON w.id = s.warehouse_id WHERE s.user_id = u.id)
              WHEN 'cashier' THEN (SELECT b.name FROM pos_cashiers s JOIN branches b ON b.id = s.branch_id WHERE s.user_id = u.id)
            END AS place,
            (SELECT revoked_at FROM team_members t WHERE t.user_id = u.id) AS revoked_at
       FROM users u
      WHERE u.role IN ('staff', 'branch', 'warehouse', 'cashier', 'pharmacist')
      ORDER BY LOWER(u.name)`,
  );
  return KINDS.filter((kind) => on[kind.role]).map((kind) => ({
    role: kind.role,
    label: kind.label,
    people: rows
      .filter((row) => row.role === kind.role && !row.revoked_at)
      .map(({ id, name, email, place }) => ({ id, name, email, place: place || '' })),
  }));
}

const staffToken = (env, user, by) =>
  signJwt(
    {
      sub: user.id,
      role: user.role,
      email: user.email,
      st: Math.floor(Date.now() / 1000),
      imp: by,
    },
    env.JWT_SECRET,
    STAFF_IDLE_SECONDS,
  );

// A login for one of the owner's people. `by` is what the audit trail will say ("the owner").
export async function startAs(db, env, userId, by) {
  const user = await db.first('SELECT id, name, email, phone, role FROM users WHERE id = ?', [
    userId,
  ]);
  if (!user || !KINDS.some((kind) => kind.role === user.role)) throw notFound('Person not found');
  if (!(await enabledRoles(db))[user.role])
    throw forbidden('That kind of login is not turned on for this store.');
  if (user.role === 'staff') await permissionsOf(db, user); // refused when this person's access was removed
  return { token: await staffToken(env, user, by), user: publicUser(user) };
}

// The Console's one-time code -> a login as the store's admin.
const sha = async (text) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export async function exchangeCode(db, env, code) {
  if (typeof code !== 'string' || code.length < 20 || code.length > 200) throw unauthorized();
  const hash = await sha(code);
  const row = await db.first(
    'SELECT user_id, by_label, expires_at FROM impersonation_codes WHERE code_hash = ? AND used_at IS NULL',
    [hash],
  );
  if (!row || row.expires_at < new Date().toISOString())
    throw unauthorized('This link has expired. Open the store from the Console again.');
  const used = await db.run(
    'UPDATE impersonation_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL',
    [new Date().toISOString(), hash],
  );
  if (!used.changes) throw unauthorized(); // someone else used it a moment earlier
  await db.run('DELETE FROM impersonation_codes WHERE expires_at < ?', [
    new Date(Date.now() - 86400000).toISOString(),
  ]);
  const user = await db.first(
    "SELECT id, name, email, phone, role FROM users WHERE id = ? AND role = 'admin'",
    [row.user_id],
  );
  if (!user) throw unauthorized();
  return {
    token: await staffToken(env, user, row.by_label),
    user: publicUser(user),
    by: row.by_label,
  };
}
