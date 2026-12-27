// The Console's people, approvals and signed agreements, kept in the Console database (records).
// Uses the pure rules in team.mjs; the Console server (console.mjs) adds the parts that run things.
import { randomBytes } from 'node:crypto';
import * as db from '../../../scripts/lib/db.mjs';
import * as currentTeam from '../../../scripts/lib/team.mjs';
import * as rich from '../../../scripts/lib/richtext.mjs';
import { EMAIL, hashPassword, makePassword, AdminError } from '../../../scripts/lib/admins.mjs';
import { loadSettings } from '../../../scripts/lib/customers.mjs';

export const OWNER = () => String(process.env.MOONLOOM_OWNER || 'owner').toLowerCase();
const id = () => randomBytes(6).toString('hex');
// the database layer says why in plain words; pass that on as a readable message
const plain = (promise) =>
  promise.catch((error) => {
    throw error instanceof currentTeam.TeamError ? error : new currentTeam.TeamError(error.message);
  });

// ---- people --------------------------------------------------------------------------------------------------------------------
export async function members() {
  const { owner, team } = await db.teamList();
  const own = owner || OWNER();
  const rest = team
    .filter((item) => item.email !== own)
    .map((item) => ({
      email: item.email,
      role: item.role === 'manager' ? 'manager' : 'admin',
      added: item.added || '',
    }));
  return [{ email: own, role: 'owner', added: '' }, ...rest];
}
// everyone who must approve a manager's request
// Every admin; the owner is not asked. Only when there is no admin at all does the owner approve, so a request can never get stuck.
export const approvers = async () => {
  const all = await members();
  const admins = all.filter((item) => item.role === 'admin').map((item) => item.email);
  return admins.length
    ? admins
    : all.filter((item) => item.role === 'owner').map((item) => item.email);
};
// everyone who signs a store's contract: every admin (the owner only when there is no admin, like approvals)
export const signers = approvers;
// the owner's sign-in email (looked up at most every 30 seconds). Everything the owner does is kept out of sight of everyone else.
let ownerCache = { at: 0, email: '' };
export async function ownerEmail() {
  if (!ownerCache.email || Date.now() - ownerCache.at > 30000) {
    try {
      ownerCache = { at: Date.now(), email: (await members())[0].email };
    } catch (error) {
      // the team service is briefly unreachable: keep using the last known owner rather than failing every page
      if (!ownerCache.email) throw error;
    }
  }
  return ownerCache.email;
}

// ---- what sales partners may do (chosen on the Sales access screen) -------------------------------------------------------------
// Which kinds of people have their own list: admins and sales partners (the owner can always do everything).
// The record keys are kept as they were: "sales" for sales partners, "admin" for admins.
const PERM_KEY = { manager: 'sales', admin: 'admin' };
export const perms = (role = 'manager') =>
  currentTeam.cleanPerms(db.get('perms', PERM_KEY[role] || 'sales'));
export function savePerms(role, choice, by = '') {
  if (!PERM_KEY[role]) throw new currentTeam.TeamError('Choose admins or sales partners.');
  const next = currentTeam.cleanPerms({ ...perms(role), ...choice });
  db.put('perms', PERM_KEY[role], { ...next, savedAt: new Date().toISOString(), by });
  return next;
}

const cleanEmail = (email) =>
  String(email || '')
    .trim()
    .toLowerCase();
export async function addManager(email, password = '', role = 'manager') {
  email = cleanEmail(email);
  if (!EMAIL.test(email)) throw new AdminError("Give the manager's email, like name@example.com");
  if ((await members()).some((item) => item.email === email))
    throw new AdminError(`${email} can already sign in.`);
  const pw = password || makePassword();
  await plain(db.teamAdd(email, hashPassword(pw), new Date().toISOString().slice(0, 10), role));
  return { email, password: pw };
}
export async function resetManagerPassword(email) {
  email = cleanEmail(email);
  const pw = makePassword();
  await plain(db.teamPassword(email, hashPassword(pw)));
  return { email, password: pw };
}
// Gives a person a new password only after `deliver(password)` has worked (it emails it), so a failed email never leaves
// someone with a password nobody knows.
export async function issueLogin(email, deliver) {
  email = cleanEmail(email);
  const pw = makePassword();
  await deliver(pw);
  await plain(db.teamPassword(email, hashPassword(pw)));
}
export async function removeMember(email) {
  email = cleanEmail(email);
  await plain(db.teamRemove(email));
  // what they asked for and nobody has answered yet is dropped; the history stays
  let count = 0;
  for (const item of approvals())
    if (item.by === email && item.status === 'pending') {
      save({ ...item, status: 'cancelled', note: 'The sales partner was removed.' });
      count++;
    }
  return { cancelled: count };
}

// ---- approvals -----------------------------------------------------------------------------------------------------------------
export const approvals = () =>
  db
    .all('approval')
    .map((item) => item.value)
    .sort((left, right) => right.at.localeCompare(left.at));
export const approval = (aid) => db.get('approval', aid);
export const save = (value) => (db.put('approval', value.id, value), value);
export function request({ title, slug, method, path, body, by }) {
  const mine = approvals().filter((item) => item.by === by && item.status === 'pending');
  if (mine.length >= 20)
    throw new currentTeam.TeamError(
      'You already have 20 requests waiting. Wait for them to be answered, or cancel some.',
    );
  return save(currentTeam.newApproval({ id: id(), title, slug, method, path, body, by }));
}
// keep only the last 300 answered requests so the list stays light
export function trim() {
  const done = approvals().filter((item) => !['pending', 'approved'].includes(item.status));
  for (const item of done.slice(300)) db.del('approval', item.id);
}

// ---- the agreement and signatures --------------------------------------------------------------------------------------------
export const agreement = () =>
  currentTeam.currentAgreement(db.get('agreement', 'main'), loadSettings().bill_business || '');
export function saveAgreement({ title, text }) {
  title = String(title || '')
    .trim()
    .slice(0, 120);
  text = rich.clean(String(text || ''));
  const letters = rich.toPlain(text).length;
  if (title.length < 3) throw new currentTeam.TeamError('Give the agreement a title.');
  if (letters < 200)
    throw new currentTeam.TeamError('The agreement text is too short to be a real agreement.');
  if (letters > 30000 || text.length > 120000)
    throw new currentTeam.TeamError('The agreement is too long (30,000 letters at most).');
  const prev = db.get('agreement', 'main');
  const cur = agreement();
  if (
    !prev &&
    title === currentTeam.DEFAULT_AGREEMENT.title &&
    text === currentTeam.DEFAULT_AGREEMENT.text
  )
    return cur; // unchanged
  db.put('agreement', 'main', {
    title,
    text,
    version: Math.max(Number(prev?.version) || 1, cur.version) + 1,
    savedAt: new Date().toISOString(),
  });
  return agreement();
}
export const consents = () =>
  db
    .all('consent')
    .map((item) => item.value)
    .sort((left, right) => right.at.localeCompare(left.at));
export const hasAccepted = (email) => currentTeam.hasAccepted(consents(), email, agreement());
export function sign({ email, name, accept, ip, agent, via = 'app' }) {
  const consent = currentTeam.makeConsent({
    id: id(),
    email,
    name,
    accept,
    agreement: agreement(),
    ip,
    agent,
    via,
  });
  db.put('consent', consent.id, consent);
  return consent;
}
