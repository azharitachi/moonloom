// Logins for branch staff: they can only see and handle the orders and stock of ONE branch (routes/branch.js).
import { conflict, forbidden, notFound } from '../../../shared/lib/http.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { hashPassword } from '../../../shared/lib/password.js';
import * as validate from '../../../shared/lib/validate.js';
import * as users from '../../../shared/repos/userRepo.js';
import { findBranch } from '../../../shared/services/fulfilment/index.js';

export const listStaff = (db, branchId) =>
  db.all(
    'SELECT u.id, u.name, u.email, u.phone, u.created_at FROM branch_staff s JOIN users u ON u.id = s.user_id WHERE s.branch_id = ? ORDER BY u.created_at',
    [branchId],
  );

export async function createStaff(db, branchId, body = {}) {
  if (!(await findBranch(db, branchId))) throw notFound('Branch not found');
  const data = {
    name: validate.text(body.name, 'Name', { max: limits.personName }),
    email: validate.email(body.email),
    phone: body.phone ? validate.phone(body.phone) : null,
    passwordHash: await hashPassword(validate.password(body.password)),
    role: 'branch',
  };
  if (await users.findByEmail(db, data.email))
    throw conflict('An account with this email already exists. Use another email.');
  const { id, statement } = users.insertStatement(data);
  await db.batch([
    statement,
    ['INSERT INTO branch_staff (user_id, branch_id) VALUES (?, ?)', [id, branchId]],
  ]);
  return (await listStaff(db, branchId)).find((item) => item.id === id);
}

async function staffRow(db, branchId, userId) {
  const row = await db.first(
    'SELECT user_id FROM branch_staff WHERE user_id = ? AND branch_id = ?',
    [userId, branchId],
  );
  if (!row) throw notFound('Staff member not found');
}
export async function removeStaff(db, branchId, userId) {
  await staffRow(db, branchId, userId);
  await db.run('DELETE FROM users WHERE id = ?', [userId]); // the branch_staff row goes with it
}
export async function resetStaffPassword(db, branchId, userId, password) {
  await staffRow(db, branchId, userId);
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [
    await hashPassword(validate.password(password)),
    userId,
  ]);
}

// The branch a signed-in staff member works for (checked on every request, so removing them takes effect at once).
export async function branchOf(db, user) {
  if (user?.role !== 'branch') throw forbidden('Branch staff only');
  const row = await db.first(
    'SELECT b.* FROM branch_staff s JOIN branches b ON b.id = s.branch_id WHERE s.user_id = ?',
    [user.id],
  );
  if (!row) throw forbidden('This login is not linked to a branch any more');
  return row;
}
