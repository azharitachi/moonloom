// Runs the real Console server with owner, admin and manager "people" and checks who may do what:
// manager limits, approval by everyone, consent before use, signed records, and one task per store at a time.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { TERMS } from '../contract-terms.mjs';

const sentMail = [];
const fakeResend = createServer((req, res) => {
  let text = '';
  req.on('data', (event) => (text += event));
  req.on('end', () => {
    sentMail.push(JSON.parse(text));
    res.setHeader('content-type', 'application/json');
    res.end('{"id":"1"}');
  });
});
await new Promise((resolve) => fakeResend.listen(4796, '127.0.0.1', resolve));
const dir = mkdtempSync(join(tmpdir(), 'roles-'));
const PORT = 4795;
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_OWNER: 'owner@x.com',
  MOONLOOM_CLOUD: '',
  RESEND_API_BASE: 'http://127.0.0.1:4796',
  MOONLOOM_STEPUP: 'off', // the emailed code before adding a store is tested in stepup.test.mjs
  CONSOLE_PUBLIC_URL: `http://127.0.0.1:${PORT}`, // where the signing links in emails point
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
for (const slug of ['acme', 'beta', 'gamma', 'delta'])
  db.put('customer', slug, {
    slug,
    name: { acme: 'Acme Traders', beta: 'Beta Mart', gamma: 'Gamma Shop', delta: 'Delta Store' }[
      slug
    ],
    adminEmail: 'a@a.com',
    driver: 'd1',
    preset: 'general',
  });
db.put('customer', 'acme', { ...db.get('customer', 'acme'), createdBy: 'm@x.com' });
db.put('customer', 'gamma', { ...db.get('customer', 'gamma'), createdBy: 'n1@x.com' });
db.put('customer', 'delta', { ...db.get('customer', 'delta'), createdBy: 'n2@x.com' });
for (const [id, slug, total] of [
  ['aaa111', 'acme', 100],
  ['bbb222', 'beta', 900],
])
  db.put('invoice', id, {
    id,
    slug,
    no: `INV-${id}`,
    customer: slug,
    status: 'sent',
    total,
    due: '2027-01-01',
    currency: 'Rs.',
    lines: [],
    history: [],
  });
db.put('team', 'a@x.com', { role: 'admin', hash: 'x', added: '' });

const child = spawn(process.execPath, ['console/server/index.mjs', `--port=${PORT}`, '--no-open'], {
  env,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let key = '';
await new Promise((res, rej) => {
  child.stdout.on('data', (event) => {
    const match = /#([a-f0-9]{20,})/.exec(String(event));
    if (match) {
      key = match[1];
      res();
    }
  });
  child.on('exit', () => rej(new Error('console did not start')));
  setTimeout(() => rej(new Error('console start timed out')), 15000);
});
const stderr = [];
child.stderr.on('data', (event) => stderr.push(String(event)));

const as = (email, role) => async (method, path, body) => {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method,
    headers: {
      'x-console-key': key,
      'x-console-user': email,
      'x-console-role': role,
      'content-type': 'application/json',
      'x-console-ip': '10.1.2.3',
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  return { ...data, jobStatus: data.status, status: res.status };
};
const owner = as('owner@x.com', 'owner');
const admin = as('a@x.com', 'admin');
const mgr = as('m@x.com', 'manager');
// ---- signing is done from the email: find the link in the mail we "sent", open it and sign
const STORE = {
  acme: 'Acme Traders',
  beta: 'Beta Mart',
  'omega-outlet': 'Omega Outlet',
  gamma: 'Gamma Shop',
  delta: 'Delta Store',
};
const signMail = async (email, kind, slug, name) => {
  const wanted = (subject) =>
    kind === 'agreement'
      ? !/Contract: |Change of sales partner: /.test(subject)
      : subject.includes(
          `${kind === 'contract' ? 'Contract: ' : 'Change of sales partner: '}${STORE[slug]}`,
        );
  const mail = [...sentMail]
    .reverse()
    .find(
      (item) =>
        item.to === email && item.subject.startsWith('Please sign:') && wanted(item.subject),
    );
  if (!mail) return { status: 400, error: 'no email with a link was sent' };
  const token = /\/sign\/([a-f0-9]{64})/.exec(mail.text)[1];
  const res = await fetch(`http://127.0.0.1:${PORT}/sign-api/${token}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ...data, status: res.status };
  return kind === 'agreement'
    ? { accepted: true, status: 200 }
    : { ...(await owner('GET', `/api/contracts/${slug}`)), status: 200 };
};

// a complete request for a live store (the Console checks it before it asks anyone to sign)
const PLAN = {
  months: 6,
  live: true,
  maxProducts: 10,
  maxCategories: 5,
  maxPromotions: 2,
  contract: TERMS,
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let count = 0;
const ok = (name, cond, extra = '') => {
  assert.ok(cond, `${name} ${extra}`);
  count++;
  console.log('  ok', name);
};
const until = async (fn, ms = 6000) => {
  const time = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - time > ms) throw new Error('timed out');
    await sleep(100);
  }
};

try {
  let currentOwner = await owner('GET', '/api/me');
  ok('owner is the owner', currentOwner.role === 'owner' && currentOwner.canApprove);
  // email is set up first: agreements and contracts are signed from emailed links
  await owner('PUT', '/api/settings', {
    bill_business: 'Acme Co',
    bill_email: 'billing@acme.test',
    resendKey: 're_test',
  });

  // ---- the team
  currentOwner = await owner('POST', '/api/team/add', { email: 'm@x.com' });
  ok(
    'adding a sales partner hands over no password: it is emailed to them when they sign',
    currentOwner.status === 200 && currentOwner.password === undefined,
  );
  currentOwner = await owner('POST', '/api/team/add', { email: 'm@x.com' });
  ok('same person cannot be added twice', currentOwner.status === 400);
  currentOwner = await mgr('GET', '/api/team');
  ok('manager cannot open the team', currentOwner.status === 403);
  currentOwner = await owner('GET', '/api/team');
  ok(
    'team lists owner, admin and manager',
    ['owner', 'admin', 'manager'].every((item) =>
      currentOwner.members.some((member) => member.role === item),
    ),
  );

  // ---- agreement first
  currentOwner = await mgr('GET', '/api/customers');
  ok(
    'manager is stopped until the agreement is signed',
    currentOwner.status === 403 && currentOwner.code === 'consent_required',
  );
  currentOwner = await mgr('GET', '/api/me');
  ok('but can ask who they are', currentOwner.status === 200 && currentOwner.needsConsent === true);
  currentOwner = await mgr('GET', '/api/consent');
  ok(
    'manager can read the agreement',
    currentOwner.agreement.text.includes('Confidential information'),
  );
  currentOwner = await mgr('POST', '/api/consent', { accept: false });
  ok(
    'declining is recorded and does not open the Console',
    currentOwner.accepted === false && (await mgr('GET', '/api/customers')).status === 403,
  );
  currentOwner = await signMail('m@x.com', 'agreement', '', ' ');
  ok('signing needs a typed name', currentOwner.status === 400);
  currentOwner = await signMail('m@x.com', 'agreement', '', 'Sara Khan');
  ok(
    'signing opens the Console',
    currentOwner.accepted === true && (await mgr('GET', '/api/customers')).status === 200,
  );
  ok(
    'owner cannot sign as a manager',
    (await signMail('owner@x.com', 'agreement', '', 'Owner Person')).status === 400,
  );

  // ---- limited access
  for (const [match, item] of [
    ['GET', '/api/billing/cloudflare'],
    ['POST', '/api/billing/invoices'],
    ['GET', '/api/setup'],
    ['POST', '/api/settings'],
    ['PUT', '/api/settings'],
    ['POST', '/api/customers/acme/delete'],
    ['GET', '/api/customers/acme/env'],
    ['PUT', '/api/agreements'],
  ])
    ok(`manager is refused ${match} ${item}`, (await mgr(match, item, {})).status === 403);
  currentOwner = await mgr('GET', '/api/customers/acme');
  ok(
    'manager can look at a store',
    currentOwner.status === 200,
    JSON.stringify(currentOwner).slice(0, 300),
  );
  ok(
    'manager cannot see secrets in meta',
    !('cfAccount' in (await mgr('GET', '/api/meta')).settings) &&
      !('bill_business' in (await mgr('GET', '/api/meta')).settings),
  );

  currentOwner = await mgr('GET', '/api/billing');
  ok(
    'manager sees only the billing of stores they set up',
    currentOwner.status === 200 &&
      currentOwner.scoped &&
      currentOwner.stores.map((store) => store.slug).join() === 'acme' &&
      currentOwner.invoices.map((invoice) => invoice.id).join() === 'aaa111' &&
      currentOwner.waiting.total === 100,
    JSON.stringify(currentOwner).slice(0, 300),
  );
  ok(
    "and cannot open another store's invoice",
    (await mgr('GET', '/api/billing/invoices/bbb222/doc')).status >= 400, // refused (not found)
  );
  currentOwner = await owner('GET', '/api/billing');
  ok('owner sees all billing', currentOwner.invoices.length === 2 && !currentOwner.scoped);

  // ---- approval by everyone
  currentOwner = await mgr('POST', '/api/customers/acme/stop', {});
  ok(
    'manager change becomes a request',
    currentOwner.needsApproval &&
      currentOwner.approval.status === 'pending' &&
      /Stop on this computer: Acme Traders/.test(currentOwner.approval.title),
    JSON.stringify(currentOwner),
  );
  const a1 = currentOwner.approval.id;
  currentOwner = await mgr('POST', `/api/approvals/${a1}/vote`, { vote: 'approve' });
  ok(
    'manager cannot approve their own request',
    currentOwner.status === 400 || currentOwner.status === 403,
  );
  currentOwner = await owner('POST', `/api/approvals/${a1}/vote`, { vote: 'approve' });
  ok(
    'the owner is not asked and cannot vote',
    currentOwner.status === 400 || currentOwner.status === 403,
    JSON.stringify(currentOwner),
  );
  currentOwner = await owner('GET', '/api/approvals');
  const seen = currentOwner.approvals.find((approval) => approval.id === a1);
  ok(
    'the owner sees it waiting for the admin only',
    seen.waitingFor.join() === 'a@x.com' && !seen.canVote,
    JSON.stringify(seen),
  );
  currentOwner = await admin('POST', `/api/approvals/${a1}/vote`, { vote: 'approve' });
  ok(
    'when every admin approves it happens',
    currentOwner.approval.status === 'done',
    JSON.stringify(currentOwner),
  );

  currentOwner = await mgr('POST', '/api/customers/acme/stop', {});
  const a2 = currentOwner.approval.id;
  currentOwner = await admin('POST', `/api/approvals/${a2}/vote`, {
    vote: 'reject',
    note: 'not now',
  });
  ok('one rejection stops it', currentOwner.approval.status === 'rejected');
  currentOwner = await admin('POST', `/api/approvals/${a2}/vote`, { vote: 'approve' });
  ok('and it cannot be approved afterwards', currentOwner.status === 400);

  currentOwner = await mgr('GET', '/api/approvals');
  ok(
    'manager sees only their own',
    currentOwner.approvals.length === 2 &&
      currentOwner.approvals.every((approval) => approval.by === 'm@x.com'),
  );

  // ---- a task that takes time, one store at a time
  currentOwner = await mgr('POST', '/api/_test/task', {
    ms: 400,
    key: 'acme',
    title: 'Manager task',
  });
  const a3 = currentOwner.approval.id;
  currentOwner = await admin('POST', `/api/approvals/${a3}/vote`, { vote: 'approve' });
  ok(
    'an approved task starts',
    currentOwner.approval.status === 'running' && currentOwner.approval.jobId,
    JSON.stringify(currentOwner),
  );
  const { jobId } = currentOwner.approval;
  currentOwner = await owner('POST', '/api/_test/task', { ms: 300, key: 'acme' });
  ok(
    'the same store is busy',
    currentOwner.status === 400 && /already has a task/.test(currentOwner.error),
    JSON.stringify(currentOwner),
  );
  currentOwner = await owner('POST', '/api/_test/task', { ms: 300, key: 'beta' });
  ok('another store runs at the same time', currentOwner.status === 200);
  currentOwner = await owner('POST', '/api/_test/task', { ms: 300 });
  ok('a task for everything has to wait', currentOwner.status === 400);
  ok('meta lists both running', (await owner('GET', '/api/meta')).busy.length === 2);
  await until(async () => (await owner('GET', `/api/jobs/${jobId}`)).jobStatus === 'done');
  currentOwner = await until(async () =>
    (await owner('GET', '/api/approvals')).approvals.find(
      (approval) => approval.id === a3 && approval.status === 'done',
    ),
  );
  ok('the request finishes as done', !!currentOwner);
  ok(
    'the task is recorded under the manager and the approvers',
    (await owner('GET', '/api/jobs')).jobs.some(
      (job) =>
        job.id === jobId &&
        job.who.startsWith('m@x.com (approved by') &&
        job.who.includes('a@x.com'),
    ),
  );

  // the history of tasks
  currentOwner = await owner('GET', '/api/activity');
  const mine = currentOwner.tasks.find((task) => task.id === jobId);
  ok(
    'the activity list says who ran it and who approved',
    mine && mine.by === 'm@x.com' && mine.who.includes('approved by') && mine.status === 'done',
    JSON.stringify(mine),
  );
  ok(
    'and lists the people and stores to filter by',
    currentOwner.people.includes('m@x.com') && currentOwner.stores.includes('acme'),
  );
  currentOwner = await mgr('GET', '/api/activity');
  ok(
    'a sales partner sees only their own tasks',
    currentOwner.tasks.length > 0 && currentOwner.tasks.every((task) => task.by === 'm@x.com'),
  );
  currentOwner = await mgr(
    'GET',
    `/api/activity/${(await owner('GET', '/api/activity')).tasks.find((task) => task.by !== 'm@x.com').id}`,
  );
  ok('and cannot open someone else’s', currentOwner.status === 400, JSON.stringify(currentOwner));
  currentOwner = await owner('GET', `/api/activity/${jobId}`);
  ok('a task keeps its log', typeof currentOwner.log === 'string' && currentOwner.startedAt);

  // approved while the store is busy -> waits, then "run now"
  await owner('POST', '/api/_test/task', { ms: 700, key: 'acme', title: 'Owner task' });
  currentOwner = await mgr('POST', '/api/_test/task', {
    ms: 100,
    key: 'acme',
    title: 'Manager task 2',
  });
  const a4 = currentOwner.approval.id;
  currentOwner = await admin('POST', `/api/approvals/${a4}/vote`, { vote: 'approve' });
  ok(
    'approved while busy: waits with a reason',
    currentOwner.approval.status === 'approved' &&
      /still|already/.test(currentOwner.approval.note) &&
      currentOwner.approval.canRun,
    JSON.stringify(currentOwner),
  );
  currentOwner = await mgr('POST', `/api/approvals/${a4}/run`);
  ok('manager cannot run it', currentOwner.status === 403);
  await until(async () => (await owner('GET', '/api/meta')).busy.length === 0);
  currentOwner = await admin('POST', `/api/approvals/${a4}/run`);
  ok(
    'Run now starts it',
    currentOwner.approval.status === 'running' || currentOwner.approval.status === 'done',
    JSON.stringify(currentOwner),
  );

  // ---- cancel, remove
  currentOwner = await mgr('POST', '/api/customers/acme/stop', {});
  const a5 = currentOwner.approval.id;
  currentOwner = await owner('POST', `/api/approvals/${a5}/cancel`);
  ok('only the requester cancels', currentOwner.status === 400);
  currentOwner = await mgr('POST', '/api/customers/acme/stop', {});
  const a6 = currentOwner.approval.id;
  currentOwner = await owner('POST', '/api/team/remove', { email: 'm@x.com' });
  ok(
    'removing a manager cancels what is waiting',
    currentOwner.cancelled === 2,
    JSON.stringify(currentOwner),
  );
  currentOwner = await owner('GET', '/api/approvals');
  ok(
    'the history stays',
    currentOwner.approvals.find((approval) => approval.id === a6).status === 'cancelled',
  );
  ok(
    'removed from the team',
    !(await owner('GET', '/api/team')).members.some((member) => member.email === 'm@x.com'),
  );
  ok(
    'an admin cannot remove an admin (only the owner can), nor the owner',
    (await admin('POST', '/api/team/remove', { email: 'a@x.com' })).status === 400 &&
      (await admin('POST', '/api/team/remove', { email: 'owner@x.com' })).status === 400,
  );

  // ---- the signed records
  await owner('POST', '/api/team/add', { email: 'm@x.com' });
  currentOwner = await owner('GET', '/api/agreements');
  const signed = currentOwner.consents.filter((consent) => consent.email === 'm@x.com');
  ok(
    'declined and accepted are both kept',
    signed.some((item) => item.decision === 'rejected') &&
      signed.some((item) => item.decision === 'accepted'),
  );
  const acc = signed.find((item) => item.decision === 'accepted');
  ok(
    'record has name, time, address, version',
    acc.name === 'Sara Khan' &&
      acc.ip === '127.0.0.1' &&
      acc.at &&
      acc.via === 'email' &&
      acc.version === 1 &&
      acc.current === true,
  );
  currentOwner = await owner('GET', `/api/agreements/${acc.id}`);
  ok(
    'a record opens as a document with the exact text',
    currentOwner.document.includes('ACCEPTED') &&
      currentOwner.document.includes('Sara Khan') &&
      currentOwner.document.includes('Confidential information'),
  );
  ok('manager cannot read records', (await mgr('GET', '/api/agreements')).status === 403);
  currentOwner = await owner('PUT', '/api/agreements', {
    title: 'New rules',
    text: 'x'.repeat(100),
  });
  ok('a too-short agreement is refused', currentOwner.status === 400);
  currentOwner = await owner('PUT', '/api/agreements', {
    title: 'New rules',
    text: 'These are the new rules for managers. '.repeat(10),
  });
  ok(
    'a new text raises the version',
    currentOwner.agreement.version === 2 && currentOwner.agreement.custom,
  );
  currentOwner = await mgr('GET', '/api/customers');
  ok(
    'and managers must sign again',
    currentOwner.status === 403 && currentOwner.code === 'consent_required',
  );
  currentOwner = await owner('GET', '/api/agreements');
  ok(
    'old signatures are kept but marked as old',
    currentOwner.consents.some((consent) => consent.id === acc.id && consent.current === false),
  );
  ok(
    'team shows who has not signed',
    (await owner('GET', '/api/team')).members.find((member) => member.email === 'm@x.com')
      .signed === false,
  );
  // ---- store contracts
  await owner('POST', '/api/consent/send', { email: 'm@x.com' }); // the new agreement version is emailed again
  await signMail('m@x.com', 'agreement', '', 'Sara Khan');
  currentOwner = await owner('GET', '/api/contracts');
  ok(
    'stores start without a contract',
    currentOwner.missing.length === 4 && !currentOwner.template.custom,
  );
  currentOwner = await mgr('POST', '/api/contracts/acme/create', { terms: TERMS });
  ok('a sales partner cannot make a contract', currentOwner.status === 403);
  currentOwner = await owner('POST', '/api/contracts/acme/create', { terms: TERMS });
  ok(
    'owner makes it, with the sales partner who brought the store',
    currentOwner.contract.partner === 'm@x.com' &&
      currentOwner.contract.text.includes('Acme Traders') &&
      currentOwner.contract.text.includes('m@x.com') &&
      currentOwner.contract.needed === 2,
    JSON.stringify(currentOwner).slice(0, 300),
  );
  ok(
    'one contract per store',
    (await owner('POST', '/api/contracts/acme/create', { terms: TERMS })).status === 400,
  );
  ok(
    'a sales partner sees only their own contracts',
    (await mgr('GET', '/api/contracts')).contracts.length === 1,
  );
  currentOwner = await owner('POST', '/api/contracts/beta/create', { terms: TERMS });
  ok(
    'a store with no sales partner needs only the admins to sign',
    currentOwner.contract.partner === '' && currentOwner.contract.needed === 1,
  );
  ok(
    "a sales partner cannot open another store's contract",
    (await mgr('GET', '/api/contracts/beta')).status === 400,
  );
  ok(
    'a signature needs a name',
    (await signMail('m@x.com', 'contract', 'acme', 'x')).status === 400,
  );
  ok(
    'the partner signs',
    (await signMail('m@x.com', 'contract', 'acme', 'Sara Khan')).contract.signatures.length === 1,
  );
  ok(
    'nobody signs twice',
    (await signMail('m@x.com', 'contract', 'acme', 'Sara Khan')).status === 400,
  );
  ok(
    'an outsider cannot sign',
    (await signMail('z@x.com', 'contract', 'acme', 'Zed Zed')).status === 400,
  );
  currentOwner = await signMail('owner@x.com', 'contract', 'acme', 'Olive Owner');
  ok('the owner does not sign contracts', currentOwner.status === 400);
  currentOwner = await mgr('GET', '/api/contracts/acme');
  ok(
    'not complete until every admin signed',
    !currentOwner.contract.complete && currentOwner.contract.waitingFor.join() === 'a@x.com',
  );
  currentOwner = await signMail('a@x.com', 'contract', 'acme', 'Adam Admin');
  ok(
    'complete once everyone signed',
    currentOwner.contract.complete &&
      currentOwner.contract.document.includes('Adam Admin') &&
      currentOwner.contract.signatures.every((signature) => signature.ip === '127.0.0.1'),
  );
  ok(
    'a sales partner cannot edit the contract wording',
    (await mgr('PUT', '/api/contracts/template', { title: 'Mine', text: 'x'.repeat(60) }))
      .status === 403,
  );
  ok(
    'a sales partner cannot make or replace a contract',
    (await mgr('POST', '/api/contracts/acme/create', { replace: true })).status === 403,
  );
  currentOwner = await owner('GET', '/api/contracts/acme');
  ok(
    'a contract signed by everyone is locked',
    currentOwner.contract.locked && currentOwner.contract.complete,
  );
  ok(
    'an unpaid invoice puts it out of force',
    !currentOwner.contract.inForce && /not been paid/.test(currentOwner.contract.notInForceBecause),
  );
  ok(
    'a sales partner can see that too',
    (await mgr('GET', '/api/contracts/acme')).contract.inForce === false,
  );
  await owner('POST', '/api/billing/invoices/aaa111/void', { reason: 'test' });
  currentOwner = await owner('GET', '/api/contracts/acme');
  ok('and it is in force again once nothing is unpaid', currentOwner.contract.inForce);
  const before = currentOwner.contract.text;
  currentOwner = await owner('POST', '/api/contracts/acme/create', { replace: true });
  ok(
    'nobody, not even an owner, can replace a contract everyone signed',
    currentOwner.status === 400,
  );
  currentOwner = await admin('POST', '/api/contracts/acme/create', { replace: true });
  ok('nor an admin', currentOwner.status === 400);
  ok(
    'and its wording is unchanged',
    (await owner('GET', '/api/contracts/acme')).contract.text === before,
  );
  currentOwner = await owner('PUT', '/api/contracts/template', {
    title: 'Service contract',
    text: 'Terms for {store}, brought in by {sales_partner}, dated {date}.',
  });
  ok(
    'the wording can be set later',
    currentOwner.template.custom && currentOwner.template.version === 2,
  );
  ok(
    'a new wording does not touch a signed contract',
    (await owner('GET', '/api/contracts/acme')).contract.text === before,
  );
  currentOwner = await owner('POST', '/api/contracts/beta/create', { replace: true });
  ok(
    'a contract nobody has signed can still be replaced, and keeps its history',
    currentOwner.contract.previous === 1 &&
      currentOwner.contract.signatures.length === 0 &&
      currentOwner.contract.text.startsWith('Terms for Beta Mart'),
  );
  // a contract written for one store
  currentOwner = await owner('POST', '/api/contracts/beta/create', {
    replace: true,
    title: 'Beta special terms',
    text: '<p>Special terms for {store}: the fees are waived for the first three months.</p>',
  });
  ok(
    'a store can have its own contract, with the store name filled in',
    currentOwner.contract.custom &&
      currentOwner.contract.title === 'Beta special terms' &&
      currentOwner.contract.text.includes('Special terms for ') &&
      !currentOwner.contract.text.includes('{store}') &&
      currentOwner.contract.signatures.length === 0,
  );
  ok(
    'the other stores keep the standard wording',
    (await owner('GET', '/api/contracts/acme')).contract.custom === false,
  );
  ok(
    'the list says which contracts are custom',
    (await owner('GET', '/api/contracts')).contracts.find((contract) => contract.slug === 'beta')
      .custom === true,
  );
  ok(
    'empty or too short wording is refused',
    (await owner('POST', '/api/contracts/beta/create', { replace: true, title: 'Beta', text: 'x' }))
      .status === 400,
  );
  ok(
    'a sales partner cannot write a store contract',
    (
      await mgr('POST', '/api/contracts/beta/create', {
        replace: true,
        title: 'Mine',
        text: `<p>${'x'.repeat(40)}</p>`,
      })
    ).status === 403,
  );
  ok(
    'a contract that everyone signed cannot be replaced by custom wording either',
    (
      await owner('POST', '/api/contracts/acme/create', {
        replace: true,
        title: 'New terms',
        text: `<p>${'x'.repeat(40)}</p>`,
      })
    ).status === 400,
  );
  currentOwner = await owner('PUT', '/api/contracts/template', {
    title: 'Formatted contract',
    text: '<h1 onclick="x()">Service contract</h1><p style="text-align:center">For <b>{store}</b> on {date}</p><script>alert(1)</script><ul><li>Fees are paid monthly.</li></ul>',
  });
  ok(
    'a formatted contract is saved cleaned',
    currentOwner.template.text.startsWith('<h1>Service contract</h1>') &&
      !/script|onclick/.test(currentOwner.template.text),
  );
  currentOwner = await owner('POST', '/api/contracts/beta/create', { replace: true });
  ok(
    'its placeholders are filled and the plain-text document is readable',
    currentOwner.contract.text.includes('<b>Beta Mart</b>') &&
      currentOwner.contract.document.includes('Service contract') &&
      currentOwner.contract.document.includes('• Fees are paid monthly.') &&
      !currentOwner.contract.document.includes('<h1>'),
  );
  currentOwner = await owner('PUT', '/api/agreements', {
    title: 'Formatted rules',
    text: `<h2>Rules</h2><p>${'These are the formatted rules for sales partners. '.repeat(8)}</p><script>x()</script>`,
  });
  ok(
    'a formatted agreement is saved cleaned and counted by its words, not its tags',
    currentOwner.agreement.text.startsWith('<h2>Rules</h2>') &&
      !currentOwner.agreement.text.includes('script'),
  );
  // ---- a sales partner sees only their own stores; a store changes hands only when everyone agrees ----
  const n1 = as('n1@x.com', 'manager');
  const n2 = as('n2@x.com', 'manager');
  const adm = as('a@x.com', 'admin');
  for (const error of ['n1@x.com', 'n2@x.com']) {
    await owner('POST', '/api/team/add', { email: error });
    await signMail(error, 'agreement', '', `Pat ${error.slice(0, 2)}`);
  }
  const slugs = async (callback) =>
    (await callback('GET', '/api/customers')).customers
      .map((customer) => customer.slug)
      .sort()
      .join();
  ok(
    'a sales partner sees only the stores they brought in',
    (await slugs(n1)) === 'gamma' && (await slugs(n2)) === 'delta',
  );
  ok(
    "and cannot open another partner's store",
    (await n1('GET', '/api/customers/delta')).status === 400,
  );
  ok('an admin sees every store except the owner’s', (await slugs(adm)).split(',').length >= 4);
  await adm('POST', '/api/contracts/gamma/create', { terms: TERMS });
  await adm('POST', '/api/contracts/delta/create', { terms: TERMS });
  currentOwner = await adm('POST', '/api/contracts/gamma/create', {
    replace: true,
    partner: 'n2@x.com',
  });
  ok(
    'a store that has a partner cannot be given to another one without a handover',
    currentOwner.status === 400 &&
      /Hand over/.test(currentOwner.error || currentOwner.message || JSON.stringify(currentOwner)),
  );
  await signMail('n1@x.com', 'contract', 'gamma', 'Pat n1');
  currentOwner = await signMail('a@x.com', 'contract', 'gamma', 'Ann Admin');
  ok('the contract is signed and fixed', currentOwner.contract.locked === true);
  ok(
    'a handover can only be started by an admin',
    (await n1('POST', '/api/contracts/gamma/handover', { to: 'n2@x.com' })).status === 403,
  );
  ok(
    'and only to a sales partner',
    (await adm('POST', '/api/contracts/gamma/handover', { to: 'nobody@x.com' })).status === 400,
  );
  ok(
    'and not to the one who has the store',
    (await adm('POST', '/api/contracts/gamma/handover', { to: 'n1@x.com' })).status === 400,
  );
  currentOwner = await adm('POST', '/api/contracts/gamma/handover', {
    to: 'n2@x.com',
    note: 'Pat n1 moves to another team',
  });
  ok(
    'the handover waits for the old partner, the new partner and every admin',
    currentOwner.contract.handover.needed === 3 &&
      currentOwner.contract.handover.waitingFor.length === 3 &&
      currentOwner.contract.handover.notice.includes('n2@x.com'),
    JSON.stringify(currentOwner.contract.handover),
  );
  ok(
    'a second handover cannot be started',
    (await adm('POST', '/api/contracts/gamma/handover', { to: 'n2@x.com' })).status === 400,
  );
  ok(
    'the new partner can read the handover but not yet the store',
    (await n2('GET', '/api/contracts/gamma')).contract.handover.canSign === true &&
      (await slugs(n2)) === 'delta',
  );
  await signMail('n2@x.com', 'handover', 'gamma', 'Pat n2');
  currentOwner = await signMail('a@x.com', 'handover', 'gamma', 'Ann Admin');
  ok(
    'until the old partner agrees the store is still theirs',
    currentOwner.contract.partner === 'n1@x.com' &&
      (await slugs(n1)) === 'gamma' &&
      (await slugs(n2)) === 'delta',
  );
  ok(
    'an outsider cannot sign the handover',
    (await signMail('z@x.com', 'handover', 'gamma', 'Zed Zed')).status === 400,
  );
  currentOwner = await signMail('n1@x.com', 'handover', 'gamma', 'Pat n1');
  ok(
    'when everyone has agreed the store changes hands',
    currentOwner.contract.partner === 'n2@x.com' &&
      !currentOwner.contract.handover &&
      currentOwner.contract.handovers.length === 1 &&
      currentOwner.contract.locked,
  );
  ok(
    'the old partner no longer sees it, the new one does',
    (await slugs(n1)) === '' && (await slugs(n2)) === 'delta,gamma',
  );
  ok(
    'and the old partner is not told anything about it',
    (await n1('GET', '/api/customers/gamma')).status === 400 &&
      (await n1('GET', '/api/contracts/gamma')).status === 400,
  );

  // a partner who has left: an admin attaches their email as proof
  await signMail('a@x.com', 'contract', 'delta', 'Ann Admin');
  await signMail('n2@x.com', 'contract', 'delta', 'Pat n2');
  await adm('POST', '/api/contracts/delta/handover', { to: 'n1@x.com' });
  ok(
    'proof is refused while the partner is still in the system',
    (
      await adm('POST', '/api/contracts/delta/handover-proof', {
        text: 'From: n2@x.com\nSubject: Re: change of sales partner\n\nI agree to hand over Delta Store.',
      })
    ).status === 400,
  );
  await owner('POST', '/api/team/remove', { email: 'n2@x.com' });
  currentOwner = await adm('GET', '/api/contracts/delta');
  ok(
    'once they have left the handover says so',
    currentOwner.contract.handover.fromHasLeft === true &&
      currentOwner.contract.handover.fromEmail === 'n2@x.com',
  );
  ok(
    'a sales partner cannot send it',
    (await n1('POST', '/api/contracts/delta/handover-email')).status === 403,
  );
  const mailsBefore = sentMail.length;
  currentOwner = await adm('POST', '/api/contracts/delta/handover-email');
  ok(
    'the partner who gives the store up was emailed when the handover was made, so it cannot be sent again within 6 hours',
    currentOwner.status === 400 &&
      /can be sent again after/.test(currentOwner.error) &&
      sentMail.length === mailsBefore,
    JSON.stringify(currentOwner).slice(0, 200),
  );
  const handoverNow = (await adm('GET', '/api/contracts/delta')).contract.handover;
  ok(
    'the screen is told when it can be sent again',
    Date.parse(handoverNow.emailed.find((entry) => entry.email === 'n2@x.com')?.again) -
      Date.now() >
      5.9 * 3600e3,
  );
  ok(
    'proof must be a whole email',
    (await adm('POST', '/api/contracts/delta/handover-proof', { text: 'ok' })).status === 400,
  );
  ok(
    'only an admin attaches proof',
    (
      await n1('POST', '/api/contracts/delta/handover-proof', {
        text: 'From: n2@x.com\n\nI agree to hand over Delta Store.',
      })
    ).status === 403,
  );
  await signMail('n1@x.com', 'handover', 'delta', 'Pat n1');
  currentOwner = await adm('POST', '/api/contracts/delta/handover-proof', {
    text: 'From: n2@x.com\nSubject: Re: change of sales partner\n\nI agree to hand over Delta Store to n1@x.com.',
    receivedOn: '2026-11-28',
    fileName: 'agree.eml',
  });
  ok(
    'with proof attached the handover still waits for the admins',
    !!currentOwner.contract.handover.proof &&
      currentOwner.contract.handover.waitingFor.length === 1 &&
      currentOwner.contract.partner === 'n2@x.com',
  );
  currentOwner = await signMail('a@x.com', 'handover', 'delta', 'Ann Admin');
  ok(
    'and then completes without their signature',
    currentOwner.contract.partner === 'n1@x.com' &&
      currentOwner.contract.handovers[0].proof === true &&
      currentOwner.contract.document.includes('agreed by email'),
  );
  ok('the new partner now sees the store', (await slugs(n1)) === 'delta');
  await signMail('a@x.com', 'contract', 'gamma', 'Ann Admin');
  await adm('POST', '/api/contracts/gamma/handover', { to: 'n1@x.com' });
  currentOwner = await adm('POST', '/api/contracts/gamma/handover-cancel');
  ok(
    'a cancelled handover leaves everything as it was',
    !currentOwner.contract.handover &&
      currentOwner.contract.partner === 'n2@x.com' &&
      (await slugs(n1)) === 'delta',
  );

  // ---- signing is by email only
  const BASE = `http://127.0.0.1:${PORT}`;
  const tokenOf = (mail) => /\/sign\/([a-f0-9]{64})/.exec(mail.text)[1];
  const linkMails = (from) =>
    sentMail.slice(from).filter((mail) => /\/sign\/[a-f0-9]{64}/.test(mail.text));
  const sentBefore = sentMail.length;
  currentOwner = await adm('POST', '/api/contracts/beta/create', { replace: true });
  const links = linkMails(sentBefore);
  ok(
    'making a contract emails each signer the full text and a link',
    links.length === 1 &&
      links[0].to === 'a@x.com' &&
      links[0].text.includes('Beta Mart') &&
      links[0].subject.startsWith('Please sign:') &&
      currentOwner.emailing.sent === 1,
    JSON.stringify(currentOwner).slice(0, 300),
  );
  ok(
    'signing inside the Console is refused and points to the email',
    (await adm('POST', '/api/contracts/beta/sign', { name: 'Ann Admin' })).status === 400 &&
      /email/i.test((await adm('POST', '/api/contracts/beta/sign', { name: 'Ann Admin' })).error),
  );
  const first = tokenOf(links[0]);
  const page = await fetch(`${BASE}/sign/${first}`);
  ok(
    'the link opens a page without any sign-in',
    page.status === 200 &&
      /text\/html/.test(page.headers.get('content-type')) &&
      /no-referrer/.test(page.headers.get('referrer-policy')),
  );
  const shown = await (await fetch(`${BASE}/sign-api/${first}`)).json();
  ok(
    'opening the link only shows the document: it signs nothing',
    shown.email === 'a@x.com' &&
      shown.text.includes('Beta Mart') &&
      (await adm('GET', '/api/contracts/beta')).contract.signatures.length === 0,
  );
  ok(
    'the database keeps only a fingerprint of the link',
    !JSON.stringify(db.all('esign')).includes(first) &&
      db.all('esign').every((item) => /^[a-f0-9]{64}$/.test(item.value.tokenHash)),
  );
  ok(
    'a made-up or malformed link is refused',
    (await fetch(`${BASE}/sign-api/${'0'.repeat(64)}`)).status === 400 &&
      (await fetch(`${BASE}/sign-api/nope`)).status === 400,
  );
  // the same person is not emailed the same text twice within 6 hours; the first link keeps working
  const again = sentMail.length;
  const tooSoon = await adm('POST', '/api/contracts/beta/send', { all: true });
  ok(
    'asking again within 6 hours sends nothing',
    tooSoon.status === 400 &&
      /can be sent again after/.test(tooSoon.error) &&
      !linkMails(again).length,
    JSON.stringify(tooSoon).slice(0, 200),
  );
  ok('and the first link still works', (await fetch(`${BASE}/sign-api/${first}`)).status === 200);
  const beforeSigning = (await adm('GET', '/api/contracts/beta')).contract;
  ok(
    'the contract says when it may be emailed again',
    beforeSigning.canSign &&
      new Date(beforeSigning.myNextEmailAt) > new Date() &&
      beforeSigning.people.length === 1 &&
      !beforeSigning.people[0].signed &&
      new Date(beforeSigning.people[0].again) > new Date(),
  );
  const copiesBefore = sentMail.length;
  currentOwner = await signMail('a@x.com', 'contract', 'beta', 'Ann Admin');
  const copies = sentMail.slice(copiesBefore).filter((mail) => /signed|Signed/.test(mail.subject));
  ok(
    'signing records the email address, the time and how it was signed',
    currentOwner.contract.signatures.some(
      (signature) => signature.email === 'a@x.com' && signature.via === 'email' && signature.at,
    ) && currentOwner.contract.complete,
  );
  ok(
    'a signed copy is emailed to the signer and to us',
    copies
      .map((mail) => mail.to)
      .sort()
      .join() === 'a@x.com,billing@acme.test' &&
      copies.every((mail) => mail.text.includes('Ann Admin') && mail.text.includes('Beta Mart')),
  );
  ok(
    'a link works once',
    (await signMail('a@x.com', 'contract', 'beta', 'Ann Admin')).status === 400,
  );
  const afterSigning = (await adm('GET', '/api/contracts/beta')).contract;
  ok(
    'after signing there is nothing left to email for that person',
    !afterSigning.canSign &&
      afterSigning.people.length === 1 &&
      afterSigning.people[0].signed &&
      (await adm('POST', '/api/contracts/beta/send', { all: true })).status === 400,
  );
  ok(
    'the signed copy shows who has signed',
    copies.every(
      (mail) => mail.text.includes('Everyone has signed (1 of 1)') && /<table/.test(mail.html),
    ),
  );

  // ---- a store asked for by an admin is set up only after its contract is signed
  const mailsAtAdd = sentMail.length;
  currentOwner = await adm('POST', '/api/onboard', {
    name: 'Omega Outlet',
    adminEmail: 'g@x.com',
    adminName: 'Gus',
    ...PLAN,
  });
  ok(
    'adding a store as an admin waits for the contract: nothing is built yet',
    currentOwner.waiting === true && currentOwner.slug === 'omega-outlet' && !currentOwner.job,
    JSON.stringify(currentOwner).slice(0, 200),
  );
  ok(
    'the signers are emailed the contract at once',
    linkMails(mailsAtAdd).length === 1 && /Omega Outlet/.test(linkMails(mailsAtAdd)[0].subject),
  );
  const waitingContract = (await adm('GET', '/api/contracts/omega-outlet')).contract;
  ok(
    'the contract says the store is waiting',
    waitingContract.waitingSetup && !waitingContract.inForce && waitingContract.people.length === 1,
  );
  ok(
    'the same name cannot be asked for twice while it waits',
    (await adm('POST', '/api/onboard', { name: 'Omega Outlet', adminEmail: 'g@x.com', ...PLAN }))
      .status === 400,
  );
  await signMail('a@x.com', 'contract', 'omega-outlet', 'Ann Admin');
  await sleep(300);
  const startedJobs = (await adm('GET', '/api/jobs')).jobs || [];
  ok(
    'when the last person signs, the set-up starts by itself',
    startedJobs.some((job) => /Set up Omega Outlet/.test(job.title)),
    JSON.stringify(startedJobs).slice(0, 200),
  );
  // a request that is withdrawn before it is signed leaves nothing behind
  currentOwner = await adm('POST', '/api/onboard', {
    name: 'Sigma Two',
    adminEmail: 's@x.com',
    ...PLAN,
  });
  ok('a second request waits too', currentOwner.waiting === true);
  currentOwner = await adm('POST', '/api/contracts/sigma-two/cancel-setup', {});
  ok(
    'withdrawing it deletes the request and its contract',
    currentOwner.cancelled === true &&
      (await adm('GET', '/api/contracts/sigma-two')).status === 400,
  );

  // ---- caches: owners and admins only
  ok('a sales partner cannot open the caches', (await mgr('GET', '/api/cache')).status === 403);
  ok(
    'a sales partner cannot clear them either',
    (await mgr('POST', '/api/cache/console/clear', {})).status === 403,
  );
  currentOwner = await adm('GET', '/api/cache');
  ok(
    'an admin sees the Console memory and the stores',
    Array.isArray(currentOwner.console) &&
      currentOwner.stores.length >= 4 &&
      'cloudflareConnected' in currentOwner,
  );
  ok(
    'an admin clears the Console memory',
    (await adm('POST', '/api/cache/console/clear', {})).cleared >= 0,
  );
  ok('an unknown store is refused', (await adm('GET', '/api/cache/nope')).status === 400);

  console.log(`\nroles: ${count} checks passed`);
} catch (error) {
  console.error('\nFAILED:', error.message, '\n', stderr.join('').slice(-1500));
  process.exitCode = 1;
} finally {
  child.kill();
  fakeResend.close();
  rmSync(dir, { recursive: true, force: true });
}
