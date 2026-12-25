// The Console's audit trail: every change anyone makes in the Console (and every refused attempt), with who, what, when, where from.
// Kept in the Console database (kind "audit", newest KEEP entries). Looking at things is not recorded, only changes.
// Passwords, keys and tokens are never written down: only the names of what was entered, never the secrets.
import { randomBytes } from 'node:crypto';
import { describeAction, storeOf, summarizeBody } from '../../../scripts/lib/team.mjs';

export const KEEP = 3000;
const SKIP = [
  /^\/api\/_test\//,
  /^\/api\/estimate$/,
  /^\/api\/settings\/check-/,
  /\/(preview|generator)$/,
]; // only look, change nothing

// A plain sentence for what was done.
const FIXED = [
  ['PUT', /^\/api\/settings$/, 'Changed the Console settings'],
  ['POST', /^\/api\/setup\/connect$/, 'Connected Cloudflare'],
  ['POST', /^\/api\/team\/add$/, 'Added a person to the team'],
  ['POST', /^\/api\/team\/password$/, 'Changed a team password'],
  ['POST', /^\/api\/team\/remove$/, 'Removed a person from the team'],
  ['POST', /^\/api\/cache\/console\/clear$/, "Cleared the Console's remembered store status"],
  ['PUT', /^\/api\/perms$/, 'Changed what a kind of user may do'],
  ['PUT', /^\/api\/agreements$/, 'Changed the sales partner agreement'],
  ['PUT', /^\/api\/contracts\/template$/, 'Changed the contract wording'],
  ['POST', /^\/api\/billing\/invoices$/, 'Made an invoice'],
  ['POST', /^\/api\/billing\/test-email$/, 'Sent a test email'],
  ['POST', /^\/api\/consent\/send$/, 'Emailed the sales partner agreement'],
  ['POST', /^\/api\/sign\/agreement$/, 'Signed the sales partner agreement (by email link)'],
  ['POST', /^\/api\/consent$/, 'Declined the sales partner agreement'],
];
const CACHE = {
  all: 'Invalidated all cached data of',
  'kv-all': 'Emptied the shared cache of',
  'kv-keys': 'Deleted cached answers of',
};
const BILL = { send: 'Sent', receipt: 'Sent a receipt for', void: 'Voided', paid: 'Marked paid:' };
const CONTRACT = {
  create: 'Made a contract for',
  sign: 'Signed the contract (by email link) of',
  send: 'Emailed the signing link of the contract of',
  'handover-sign': 'Signed the change of sales partner (by email link) of',
  'handover-send': 'Emailed the signing link of the handover of',
};
const MORE = {
  'reset-password': 'Reset the admin password of',
  delete: 'Deleted',
  env: 'Changed the settings (environment) of',
  'go-live': 'Made live:',
  address: 'Changed the web address of',
};

export function describe(method, path, body, nameOf = (text) => text) {
  for (const [found, re, text] of FIXED) if (method === found && re.test(path)) return text;
  let match = path.match(/^\/api\/billing\/invoices\/([^/]+)\/([a-z]+)$/);
  if (match && BILL[match[2]]) return `${BILL[match[2]]} invoice ${match[1].slice(0, 8)}`;
  match = path.match(/^\/api\/cache\/([a-z0-9-]+)\/invalidate$/);
  if (match) return `${CACHE[body?.what] || 'Invalidated cache of'} ${nameOf(match[1])}`;
  match = path.match(/^\/api\/contracts\/([a-z0-9-]+)\/([a-z]+)$/);
  if (match && CONTRACT[match[2]]) return `${CONTRACT[match[2]]} ${nameOf(match[1])}`;
  match = path.match(/^\/api\/approvals\/([^/]+)\/([a-z]+)$/);
  if (match) {
    const verb =
      match[2] === 'vote'
        ? body?.vote === 'approve' || body?.vote === true || body?.vote === 'yes'
          ? 'Approved'
          : 'Rejected'
        : { cancel: 'Cancelled', run: 'Ran' }[match[2]] || match[2];
    return `${verb} request ${match[1].slice(0, 8)}`;
  }
  match = path.match(/^\/api\/customers\/([a-z0-9-]+)\/([a-z-]+)$/);
  if (match && MORE[match[2]]) return `${MORE[match[2]]} ${nameOf(match[1])}`;
  return describeAction(method, path, body, nameOf);
}

// result: ok | denied | failed | approval (waiting for the admins)
export function entry({
  actor,
  method,
  path,
  body,
  query,
  result,
  error = '',
  nameOf,
  now = new Date(),
}) {
  return {
    id: `${now.toISOString()}-${randomBytes(3).toString('hex')}`,
    at: now.toISOString(),
    by: actor.email,
    role: actor.role,
    ip: actor.ip || '',
    what: describe(method, path, body, nameOf),
    store: storeOf(path),
    method,
    path: path.slice(0, 160),
    details: summarizeBody(body).map(([key, statements]) =>
      statements.length > 40 ? `${key}: ${statements.slice(0, 40)}…` : `${key}: ${statements}`,
    ),
    result,
    error: String(error || '').slice(0, 300),
  };
}
export const worthRecording = (method, path) =>
  method !== 'GET' && method !== 'HEAD' && !SKIP.some((re) => re.test(path));
