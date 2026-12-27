// Who may do what in the online Console.
//   owner   the login set when the Console was put online. Always works. Approves.
//   admin   partners added with node scripts/cloud-console-admins.mjs. Everything the owner can do, and they approve too.
//   sales partner (stored as role "manager"): limited access: can look at stores, but every change they ask for waits until EVERY admin approves it (the owner is not asked, unless there is no admin).
// Pure functions (no database, no network) so the rules are easy to test.
import { createHash } from 'node:crypto';
import * as rich from './richtext.mjs';

export const ROLES = ['owner', 'admin', 'manager', 'member']; // member: a person with a free account who makes their own store
export const isApprover = (role) => role === 'owner' || role === 'admin';
export class TeamError extends Error {}

// ---- what a sales partner may do ---------------------------------------------------------------------------------------------------
// 'read'     look at it
// 'free'     the Console's own plumbing for signing in and approvals (checked inside)
// 'approval' a change: it is kept as a request until every owner and admin approves it, then it runs
// 'deny'     not for sales partners at all (secrets, money, the team, deleting a store)
const DENY_GET = [
  /^\/api\/setup(\/|$)/,
  /^\/api\/billing\/cloudflare$/,
  /^\/api\/team(\/|$)/,
  /^\/api\/perms(\/|$)/,
  /^\/api\/agreements(\/|$)/,
  /^\/api\/cache(\/|$)/,
  /^\/api\/customers\/[a-z0-9-]+\/env$/,
];
const DENY_CHANGE = [
  /^\/api\/settings(\/|$)/,
  /^\/api\/setup(\/|$)/,
  /^\/api\/billing(\/|$)/,
  /^\/api\/team(\/|$)/,
  /^\/api\/perms(\/|$)/,
  /^\/api\/agreements(\/|$)/,
  /^\/api\/cache(\/|$)/,
  /^\/api\/customers\/[a-z0-9-]+\/(reset-password|delete|env)$/,
];
const FREE = [
  /^\/api\/me(\/|$)/,
  /^\/api\/approvals(\/|$)/,
  /^\/api\/activity(\/|$)/,
  /^\/api\/consent(\/|$)/,
  /^\/api\/contracts(\/|$)/,
];
const LOOKING = [
  /^\/api\/customers\/[a-z0-9-]+\/(preview|generator|open-admin)$/,
  /^\/api\/estimate$/,
]; // POSTs that only look (open-admin: signing in to the store as its admin, which owners, admins and sales partners may all do)

// ---- what each sales partner permission covers -------------------------------------------------------------------------------------
// The owner chooses which of these admins and sales partners have (Access screen). Everything is on to start with,
// which is how the Console worked before the choice existed. Switching one off turns that kind of request into a "no" at once.
const act = (...names) => ({
  method: 'POST',
  re: new RegExp(`^/api/customers/[a-z0-9-]+/(${names.join('|')})$`),
});
export const PERMS = [
  {
    key: 'onboard',
    group: 'Stores',
    label: 'Add a new store',
    hint: 'Set up a new store for a shop owner.',
    match: [{ method: 'POST', re: /^\/api\/onboard$/ }],
  },
  {
    key: 'update',
    group: 'Stores',
    label: 'Update a store',
    hint: 'Publish the newest version to one store, or to all stores.',
    match: [act('update'), { method: 'POST', re: /^\/api\/update-all$/ }],
  },
  {
    key: 'rollback',
    group: 'Stores',
    label: 'Roll back an update',
    hint: 'Go back to the version a store had before its last update.',
    match: [act('rollback')],
  },
  {
    key: 'database',
    group: 'Stores',
    label: "Update a store's database and photos",
    hint: 'Run database updates and copy photos to live storage.',
    match: [act('database', 'copy-photos')],
  },
  {
    key: 'testdata',
    group: 'Stores',
    label: 'Make test data',
    hint: 'Fill a store with practice products and orders.',
    match: [act('generate')],
  },
  {
    key: 'running',
    group: 'Stores',
    label: 'Start, stop or make a store live',
    hint: 'Also covers stopping every store running on this computer.',
    match: [act('start', 'stop', 'go-live'), { method: 'POST', re: /^\/api\/stop-all$/ }],
  },
  {
    key: 'address',
    group: 'Stores',
    label: "Change a store's web address",
    hint: "Prepare and switch a store to its own address, or to the customer's own domain.",
    match: [
      act(
        'address-setup',
        'address',
        'images-setup',
        'own-domain',
        'own-domain-check',
        'own-domain-email',
        'own-domain-remove',
      ),
    ],
  },
  {
    key: 'marketing',
    group: 'Stores',
    label: "Run a store's marketing requests",
    hint: 'Invoice, start and finish the ads a store asked for.',
    match: [act('marketing-invoice', 'marketing-paid', 'marketing-started', 'marketing-finished')],
  },
  {
    key: 'subscription',
    group: 'Subscription',
    label: 'Extend, set or end a subscription',
    hint: "Change a store's end date or switch it off.",
    match: [act('extend', 'set', 'expire')],
  },
  {
    key: 'support',
    group: 'Store settings',
    label: "Change a store's support contact",
    hint: 'Name, email, phone, WhatsApp and hours shown to shoppers.',
    match: [act('support')],
  },
  {
    key: 'limits',
    group: 'Store settings',
    label: "Change a store's limits",
    hint: 'How much a store may hold or do.',
    match: [act('limits')],
  },
  {
    key: 'integrations',
    group: 'Store settings',
    label: 'Change couriers and payments',
    hint: "A store's delivery and payment connections.",
    match: [act('integrations')],
  },
  {
    key: 'features',
    group: 'Store settings',
    label: 'Switch store features on or off',
    hint: 'Prescriptions, messages, WhatsApp, the till, sales tax, FBR invoicing, warehouses and branches.',
    match: [
      act(
        'rx',
        'inbox',
        'slots',
        'whatsapp',
        'restaurant',
        'appointments',
        'pos',
        'tax',
        'fbr',
        'warehouses',
        'branches',
      ),
    ],
  },
  {
    key: 'billing',
    group: 'Billing',
    label: 'See billing and invoices',
    hint: 'Sales partners only see the stores they set up and can never create or change invoices.',
    match: [{ method: 'GET', re: /^\/api\/billing(\/(?!cloudflare$).*)?$/ }],
  },
];
export const defaultPerms = () => Object.fromEntries(PERMS.map((perm) => [perm.key, true]));
// whatever was saved, made safe: only known keys, only true/false, anything missing stays on
export function cleanPerms(saved) {
  const out = defaultPerms();
  if (saved && typeof saved === 'object')
    for (const perm of PERMS)
      if (typeof saved[perm.key] === 'boolean') out[perm.key] = saved[perm.key];
  return out;
}
export const permKey = (method, path) =>
  PERMS.find((perm) =>
    perm.match.some(
      (item) =>
        (item.method === method || (item.method === 'GET' && method === 'HEAD')) &&
        item.re.test(path),
    ),
  )?.key || '';

export function classify(method, path, perms = null) {
  const kind = classifyBase(method, path);
  if (perms && (kind === 'approval' || kind === 'read')) {
    const key = permKey(method, path);
    if (key && perms[key] === false) return 'deny';
  }
  return kind;
}
function classifyBase(method, path) {
  if (FREE.some((re) => re.test(path))) return 'free';
  if (method === 'GET' || method === 'HEAD')
    return DENY_GET.some((re) => re.test(path)) ? 'deny' : 'read';
  if (DENY_CHANGE.some((re) => re.test(path))) return 'deny';
  if (LOOKING.some((re) => re.test(path))) return 'read';
  return 'approval';
}

// A sentence for "what is being asked", e.g. "Update Acme Traders".
const ACTS = {
  update: 'Update',
  delete: 'Delete',
  env: 'Change the settings (environment) of',
  rollback: 'Roll back the last update of',
  'copy-photos': 'Copy photos to live storage for',
  database: 'Update the database of',
  generate: 'Make test data in',
  extend: 'Extend the subscription of',
  set: 'Set the end date of',
  expire: 'Expire the subscription of',
  support: 'Change the support contact of',
  limits: 'Change the limits of',
  integrations: 'Change couriers and payments of',
  rx: 'Change prescriptions of',
  restaurant: 'Change the restaurant type of',
  appointments: 'Change appointments of',
  whatsapp: 'Change WhatsApp messages and credits of',
  pos: 'Change the till of',
  tax: 'Change sales tax of',
  fbr: 'Change FBR invoicing of',
  warehouses: 'Change warehouses of',
  branches: 'Change branches of',
  start: 'Start on this computer:',
  stop: 'Stop on this computer:',
  'go-live': 'Make live:',
  'address-setup': 'Prepare the own address of',
  'images-setup': 'Change where the photos load from, for',
  address: 'Change the web address of',
  'own-domain': "Add a customer's own domain to",
  'own-domain-check': 'Check the own domain of',
  'own-domain-email': 'Email the own-domain steps for',
  'own-domain-remove': 'Remove the own domain of',
  'marketing-invoice': 'Invoice the ads asked for by',
  'marketing-paid': 'Note the payment for the ads of',
  'marketing-started': 'Start the ads of',
  'marketing-finished': 'Finish the ads of',
};
export function describeAction(method, path, body = {}, nameOf = (text) => text) {
  if (method === 'POST' && path === '/api/onboard')
    return `Set up a new store: ${String(body.name || '').slice(0, 40)}`;
  if (method === 'POST' && path === '/api/update-all') return 'Update all stores';
  if (method === 'POST' && path === '/api/stop-all')
    return 'Stop every store running on this computer';
  const match = path.match(/^\/api\/customers\/([a-z0-9-]+)\/([a-z-]+)$/);
  if (match)
    return `${ACTS[match[2]] || `Run "${match[2]}" on`} ${nameOf(match[1])}`.replace(/:\s+/, ': ');
  return `${method} ${path}`.slice(0, 80);
}
// What kind of change a request is (the last part of its address), and whether it is one that is hard to undo.
export const actionOf = (path) =>
  path === '/api/onboard'
    ? 'onboard'
    : path === '/api/update-all'
      ? 'update-all'
      : path === '/api/stop-all'
        ? 'stop-all'
        : (path.match(/^\/api\/customers\/[a-z0-9-]+\/([a-z-]+)$/) || [])[1] || '';
const RISKY = new Set([
  'stop',
  'stop-all',
  'rollback',
  'expire',
  'database',
  'go-live',
  'update-all',
  'address',
  'own-domain',
  'own-domain-remove',
]);
export const isRisky = (path) => RISKY.has(actionOf(path));
// The store an action is about ('' when it is about none or all).
export const storeOf = (path) => (path.match(/^\/api\/customers\/([a-z0-9-]+)\//) || [])[1] || '';

// A short, safe description of what was entered, for the people who approve. Secrets are never shown.
const SECRETISH = /pass|pin\b|token|secret|salt|credential|key|auth/i;
export function summarizeBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.entries(body)
    .filter(([key]) => !SECRETISH.test(key))
    .slice(0, 16)
    .map(([key, value]) => [
      key,
      value === null || value === undefined || value === ''
        ? '(empty)'
        : Array.isArray(value)
          ? `${value.length} item${value.length === 1 ? '' : 's'}`
          : typeof value === 'object'
            ? '(several settings)'
            : String(value).slice(0, 80),
    ]);
}

// ---- approvals ---------------------------------------------------------------------------------------------------------------
// status: pending -> approved (everyone said yes) -> running -> done | failed ;  or rejected ;  or cancelled (by the sales partner)
export function newApproval({
  id,
  title,
  slug = '',
  method,
  path,
  body = {},
  by,
  now = new Date(),
}) {
  return {
    id,
    title,
    slug,
    method,
    path,
    body,
    by,
    at: now.toISOString(),
    status: 'pending',
    votes: [],
    jobId: '',
    note: '',
  };
}

// `approvers` = the emails of every admin right now (the owner only when there is no admin) (someone added later must approve too; someone removed no longer needs to).
export function tally(next, approvers) {
  const list = [...new Set(approvers.map((approver) => approver.toLowerCase()))];
  const yes = new Set(
    next.votes.filter((vote) => vote.vote === 'approve').map((vote) => vote.email),
  );
  return {
    rejected: next.votes.some((vote) => vote.vote === 'reject'),
    approved: list.filter((item) => yes.has(item)),
    waitingFor: list.filter((item) => !yes.has(item)),
  };
}

export function castVote(value, approvers, { email, role, vote, note = '', now = new Date() }) {
  email = String(email || '').toLowerCase();
  if (!isApprover(role) || !approvers.map((approver) => approver.toLowerCase()).includes(email))
    throw new TeamError('Only an admin can approve or reject.');
  if (value.status !== 'pending') throw new TeamError(`This request is already ${value.status}.`);
  if (!['approve', 'reject'].includes(vote)) throw new TeamError('Choose approve or reject.');
  if (value.votes.some((currentVote) => currentVote.email === email))
    throw new TeamError('You already answered this request.');
  const next = {
    ...value,
    votes: [
      ...value.votes,
      { email, role, vote, note: String(note).trim().slice(0, 300), at: now.toISOString() },
    ],
  };
  const currentTally = tally(next, approvers);
  if (currentTally.rejected) next.status = 'rejected';
  else if (!currentTally.waitingFor.length) next.status = 'approved';
  return next;
}

export function cancel(job, email) {
  if (job.status !== 'pending') throw new TeamError(`This request is already ${job.status}.`);
  if (job.by !== String(email).toLowerCase())
    throw new TeamError('Only the person who asked can cancel it.');
  return { ...job, status: 'cancelled' };
}

// ---- the agreement a sales partner signs before first use ------------------------------------------------------------------------
export const DEFAULT_AGREEMENT = {
  title: 'eStore Operations Console: Sales Partner Access Agreement',
  text: `This agreement is between {company} ("the Company") and you ("the Sales Partner"). Read it carefully. You must accept it before you can use the eStore Operations Console.

1. Your role
You work with the Company as an independent sales partner, not as an employee, agent or partner in a business. You cannot sign contracts, make promises, set prices or accept money for the Company unless the Company has agreed to it in writing. You use the Console only to look after the stores the Company assigns to you. Every change you ask for is sent to the Company's owners and administrators and happens only after all of them approve it. You must not try to get around this.

2. Confidential information
Store details, shop owners' and customers' information, orders, prices, commissions, contract terms, credentials, keys, the Company's methods and software, and anything else you learn through the Console or your work for the Company are confidential. You must keep it secret, use it only for your work for the Company, and not copy, share, sell or publish it. This duty lasts during your time as a Sales Partner and for 3 years after it ends. It does not apply to information that is public through no fault of yours, that you already knew lawfully, or that you must disclose because a court or a government authority requires it; in that case tell the Company first, if the law allows.

3. Honest dealing with shop owners
You must describe the Company's service, prices, commission and contract terms truthfully and exactly as they are written. You must not make false or misleading claims, promise anything that is not in the contract, pressure anyone, or hide any charge. You must treat shop owners and their customers with respect, and tell the Company at once if you learn that a shop owner was misled.

4. Money
You must not collect, hold or ask for any payment for a store except through an invoice from the Company. Any commission or fee for you is paid only as agreed in writing with the Company. You must not take gifts, money or favours from a shop owner, supplier or anyone else in return for how you deal with the Company or its stores.

5. Conflicts of interest and fair conduct
Tell the Company before you take part in any decision, or any store, where you or your family have a financial interest, or where your own business would compete with the Company or the shop owner. You must follow the laws against bribery, corruption, fraud and money laundering. You must not offer or accept a bribe or a kickback, and you must not harass, discriminate against or threaten anyone.

6. Keeping the business you bring
You must not use the Company's information or your access to move a store, its owner or its Company-supplied services away from the Company, or to arrange for the owner to deal with you directly or with another provider so that the Company loses its fees. While you are a Sales Partner you must not take the Company's customers, or its staff, for a competing service, and you must not tell them to leave the Company. This clause does not stop you from working for others after your access ends, or from doing business with people who were never the Company's customers through your work.

7. Your login
Your account is personal. Do not share your password or the sign-in codes sent to your email, and do not let anyone else use the Console as you. Tell the Company at once if you think your account was used by someone else, and tell it within 24 hours if you lose a device with access or learn of any leak of information.

8. Personal data
You will see personal data of shop owners and their customers. You must handle it in line with the law that applies to it, including Pakistan's data protection and cybercrime laws, take only what your work needs, keep it safe, never send it by insecure means, and delete what you no longer need.

9. Ownership
The Console, the store software, the Company's names, logos, documents and everything you receive from the Company stay the property of the Company. This agreement gives you only the right to use them for your work for the Company. You must not copy them, reverse engineer them, or use the Company's name in a way that suggests more than this agreement allows.

10. What the Company agrees
The Company will give you the access you need for your assigned stores, tell you clearly what is expected of you, pay what it has agreed to pay you on time, protect your personal details and use them only to run this relationship, tell you before it changes this agreement, listen to any concern you raise in good faith, and not punish you for reporting a problem honestly. If you tell the Company about wrongdoing, it will deal with it fairly and keep your name private as far as it can.

11. Records
The Console records who asked for what, who approved it, and when. You agree that these records, and this agreement, may be kept and used by the Company to show what happened, and that the Company may review your use of the Console for security and for fairness to all parties.

12. Misuse
You must not damage, disrupt or misuse any store, database, or service, try to reach anything you are not given access to, or make changes outside your work. If you break this agreement, you are responsible for the harm you cause. The Company may remove your access at any time, and may ask a court to stop a breach of clause 2, 6 or 9 and take legal action for serious misuse. A court may order this because money alone may not repair that harm.

13. Responsibility
Neither side is responsible for losses that neither could reasonably foresee, or for events outside its control. Nothing in this agreement limits responsibility for fraud, deliberate wrongdoing or anything else the law does not allow to be limited.

14. Ending
Your access ends when the Company removes it, when you stop working for the Company, or when either side gives the other 14 days' notice. The Company may end it at once if you seriously break this agreement. When it ends you must stop using the Console, return or delete all Company and customer information you hold, and confirm this to the Company if it asks. Clauses 2, 6, 8, 9, 12, 13 and 15 continue after that.

15. Electronic signature
You agree that typing your full name below, and pressing "I accept and sign", is your signature and has the same effect as signing on paper, as allowed by the Electronic Transactions Ordinance, 2002 of Pakistan. The Company keeps this text, your name, the time and your sign-in details as proof.

16. General
This is the whole agreement about your use of the Console. If a part of it is not valid, the rest stays in force. A change to it is valid only when you are shown the new text and accept it. The Company's failure to act on a breach once does not stop it acting later.

17. Law
This agreement is governed by the laws of Pakistan, and the courts of Pakistan decide any dispute that cannot be settled by talking first.`,
};

export const hashText = (text) => createHash('sha256').update(String(text)).digest('hex');

// The agreement in force: the Company's own text (saved in the Console's settings) or the default, with its name filled in.
export function currentAgreement(saved, company = '') {
  const currentSaved = saved && typeof saved === 'object' ? saved : {};
  const raw = String(currentSaved.text || '').trim() ? currentSaved : DEFAULT_AGREEMENT;
  const text = rich.fill(String(raw.text), { company: company.trim() || 'eStore Operations Inc.' });
  return {
    title: String(raw.title || DEFAULT_AGREEMENT.title),
    text,
    version: Number(currentSaved.version) || 1,
    hash: hashText(`${raw.title}\n${text}`),
    custom: raw === currentSaved,
  };
}

export const hasAccepted = (records, email, agreement) =>
  records.some(
    (record) =>
      record.email === String(email).toLowerCase() &&
      record.decision === 'accepted' &&
      record.hash === agreement.hash,
  );

// One signed (or declined) agreement. Keeps the whole text, so it still proves what was agreed if the wording changes later.
export function makeConsent({
  id,
  email,
  name,
  accept,
  agreement,
  ip = '',
  agent = '',
  via = 'app',
  now = new Date(),
}) {
  const typed = String(name || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (accept && typed.length < 3) throw new TeamError('Type your full name to sign.');
  return {
    id,
    email: String(email).toLowerCase(),
    name: typed.slice(0, 120),
    decision: accept ? 'accepted' : 'rejected',
    title: agreement.title,
    version: agreement.version,
    hash: agreement.hash,
    text: agreement.text,
    at: now.toISOString(),
    ip: String(ip).slice(0, 64),
    agent: String(agent).slice(0, 200),
    via: via === 'email' ? 'email' : 'app',
  };
}

// The record as a plain-text document, to print or keep.
export function consentDocument(item) {
  return [
    item.title,
    '='.repeat(Math.min(72, item.title.length)),
    '',
    rich.toPlain(item.text),
    '',
    '-'.repeat(72),
    `Decision:    ${item.decision === 'accepted' ? 'ACCEPTED' : 'DECLINED'}`,
    `Signed as:   ${item.name || '(no name: declined)'}`,
    `Account:     ${item.email}`,
    `Date (UTC):  ${item.at}`,
    `Agreement:   version ${item.version}, fingerprint ${item.hash}`,
    `Signed by:   ${item.via === 'email' ? 'the link emailed to the account address' : 'typing in the Console'}`,
    `From:        ${item.ip || 'unknown address'}`,
    `Browser:     ${item.agent || 'unknown'}`,
    '',
  ].join('\n');
}
