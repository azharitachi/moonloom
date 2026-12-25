// Runs the real Console server and checks what the owner keeps to themselves, who must sign and approve,
// who can remove whom, and what sales partners may do (the Access screen).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { TERMS } from '../contract-terms.mjs';

const dir = mkdtempSync(join(tmpdir(), 'owner-'));
const PORT = 4796;
const OWNER = 'owner@x.com';
const env = {
  ...process.env,
  CONSOLE_DB_FILE: join(dir, 'console.db'),
  MOONLOOM_ROLES_TEST: '1',
  MOONLOOM_STEPUP: 'off', // this test is about approvals; the emailed code has its own test
  MOONLOOM_OWNER: OWNER,
  MOONLOOM_CLOUD: '',
};
Object.assign(process.env, env);
const db = await import('../../scripts/lib/db.mjs');
const store = (slug, name, createdBy, createdByRole) =>
  db.put('customer', slug, {
    slug,
    name,
    adminEmail: 'a@a.com',
    driver: 'd1',
    preset: 'general',
    createdBy,
    createdByRole,
  });
store('ownershop', 'Owner Shop', OWNER, 'owner');
store('adminshop', 'Admin Shop', 'a@x.com', 'admin');
store('salesshop', 'Sales Shop', 'm@x.com', 'manager');
const inv = (id, slug, extra = {}) =>
  db.put('invoice', id, {
    id,
    slug,
    no: `INV-${id}`,
    customer: slug,
    status: 'sent',
    total: 100,
    due: '2027-01-01',
    currency: 'Rs.',
    lines: [],
    history: [],
    ...extra,
  });
inv('o1', 'ownershop');
inv('a1', 'adminshop');
inv('o2', 'adminshop', { createdBy: OWNER, createdByRole: 'owner' }); // made by the owner for an admin's store
db.put('team', 'a@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'b@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'm@x.com', { role: 'manager', hash: 'x', added: '' });
// the sales partner has already signed the agreement (signing itself is from email and is tested in roles and esign)
(await import('../../console/server/lib/teamdata.mjs')).sign({
  email: 'm@x.com',
  name: 'Sara Khan',
  accept: true,
  via: 'email',
});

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
    },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  const text = await res.text();
  let data = {};
  try {
    data = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { ...data, status: res.status, raw: text };
};
const owner = as(OWNER, 'owner');
const admin = as('a@x.com', 'admin');
const _admin2 = as('b@x.com', 'admin');
const mgr = as('m@x.com', 'manager');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let count = 0;
const ok = (name, cond, extra = '') => {
  assert.ok(cond, `${name} ${extra}`);
  count++;
  console.log('  ok', name);
};
const slugs = (result) =>
  result.customers
    .map((customer) => customer.slug)
    .sort()
    .join();

try {
  // ---- stores the owner set up are theirs alone
  ok(
    'the owner sees every store',
    slugs(await owner('GET', '/api/customers')) === 'adminshop,ownershop,salesshop',
  );
  ok(
    "an admin does not see the owner's store",
    slugs(await admin('GET', '/api/customers')) === 'adminshop,salesshop',
  );
  ok(
    'a sales partner sees only the store they brought in',
    slugs(await mgr('GET', '/api/customers')) === 'salesshop',
  );
  ok(
    'opening it by its address says it does not exist',
    (await admin('GET', '/api/customers/ownershop')).status === 400,
  );
  ok(
    'a request about it is not even queued',
    (await mgr('POST', '/api/customers/ownershop/update', {})).status === 400,
  );
  ok(
    'no invoice can be made for it by others',
    (await admin('POST', '/api/billing/invoices', { slug: 'ownershop' })).status === 400,
  );

  // ---- tasks, audit trail and invoices of the owner are hidden
  let currentOwner = await owner('POST', '/api/_test/task', {
    ms: 20,
    key: 'adminshop',
    title: 'Owner task',
  });
  await sleep(200);
  currentOwner = await admin('POST', '/api/_test/task', {
    ms: 20,
    key: 'adminshop',
    title: 'Admin task',
  });
  await sleep(200);
  currentOwner = await admin('GET', '/api/activity');
  ok(
    "an admin sees their own task but not the owner's",
    currentOwner.tasks.some((task) => task.title === 'Admin task') &&
      !currentOwner.tasks.some((task) => task.title === 'Owner task'),
  );
  ok('the people filter does not list the owner', !currentOwner.people.includes(OWNER));
  currentOwner = await owner('GET', '/api/activity');
  ok(
    'the owner sees both',
    ['Admin task', 'Owner task'].every((item) =>
      currentOwner.tasks.some((task) => task.title === item),
    ),
  );
  await owner('PUT', '/api/perms', { perms: {} });
  currentOwner = await admin('GET', '/api/audit');
  ok(
    'the audit trail has nothing the owner did',
    currentOwner.entries.length > 0 &&
      currentOwner.entries.every((entry) => entry.by !== OWNER && entry.role !== 'owner') &&
      !currentOwner.people.includes(OWNER),
  );
  currentOwner = await owner('GET', '/api/audit');
  ok(
    'but the owner sees it',
    currentOwner.entries.some((entry) => entry.by === OWNER),
  );
  currentOwner = await admin('GET', '/api/billing');
  ok(
    "an admin sees invoices of their stores only, not the owner's",
    currentOwner.invoices.map((invoice) => invoice.id).join() === 'a1',
  );
  ok(
    "the stats bar of an admin counts only the invoices they can see, not the owner's",
    currentOwner.waiting.count === 1 &&
      currentOwner.waiting.total === 100 &&
      currentOwner.paidThisMonth === 0,
  );
  currentOwner = await owner('GET', '/api/billing');
  ok('the owner sees all invoices', currentOwner.invoices.length === 3);
  ok('and the stats bar of the owner counts all of them', currentOwner.waiting.count === 3);
  ok(
    'an invoice of the owner cannot be opened by an admin',
    (await admin('GET', '/api/billing/invoices/o2/doc')).status === 400 &&
      (await admin('GET', '/api/billing/invoices/o1/doc')).status === 400,
  );

  // ---- contracts: none for a store the owner set up
  currentOwner = await owner('GET', '/api/contracts');
  ok(
    'the owner is not asked for a contract for their own store',
    currentOwner.missing
      .map((item) => item.slug)
      .sort()
      .join() === 'adminshop,salesshop',
  );
  ok(
    'and one cannot be made for it',
    (await owner('POST', '/api/contracts/ownershop/create', { terms: TERMS })).status === 400,
  );
  currentOwner = await admin('GET', '/api/contracts');
  ok(
    'an admin is asked for contracts of admin and sales stores',
    currentOwner.missing
      .map((item) => item.slug)
      .sort()
      .join() === 'adminshop,salesshop',
  );
  currentOwner = await admin('POST', '/api/contracts/salesshop/create', { terms: TERMS });
  ok(
    'a store a sales partner brought needs the partner and every admin',
    currentOwner.contract.partner === 'm@x.com' && currentOwner.contract.needed === 3,
  );
  currentOwner = await admin('POST', '/api/contracts/adminshop/create', { terms: TERMS });
  ok(
    'a store an admin brought needs every admin, not the owner',
    currentOwner.contract.needed === 2 && !currentOwner.contract.waitingFor.includes(OWNER),
  );
  ok(
    'the owner does not sign',
    (await owner('POST', '/api/contracts/adminshop/sign', { name: 'Olive Owner' })).status === 400,
  );

  // ---- agreement: only sales partners
  currentOwner = await owner('GET', '/api/me');
  ok(
    'the owner and admins sign no agreement',
    currentOwner.needsConsent === undefined &&
      (await admin('GET', '/api/me')).needsConsent === undefined,
  );
  ok('a sales partner has signed one', (await mgr('GET', '/api/me')).needsConsent === false);

  // ---- approvals: every admin, the owner never named
  currentOwner = await mgr('POST', '/api/customers/salesshop/update', {});
  ok(
    "a sales partner's change waits for every admin",
    currentOwner.needsApproval &&
      currentOwner.approval.waitingFor.sort().join() === 'a@x.com,b@x.com',
  );
  const aid = currentOwner.approval.id;
  currentOwner = await admin('POST', `/api/approvals/${aid}/vote`, { vote: 'approve' });
  ok(
    'one admin is not enough',
    currentOwner.approval.status === 'pending' &&
      currentOwner.approval.waitingFor.join() === 'b@x.com',
  );
  currentOwner = await owner('POST', `/api/approvals/${aid}/vote`, { vote: 'approve' });
  ok('the owner is not one of the approvers', currentOwner.status === 400);

  // ---- team: the owner sees everyone, admins do not see the owner
  currentOwner = await owner('GET', '/api/team');
  ok(
    'the owner sees every user',
    ['owner', 'admin', 'manager'].every((item) =>
      currentOwner.members.some((member) => member.role === item),
    ) && currentOwner.members.length === 4,
  );
  ok(
    'and can remove any of them but themself',
    currentOwner.members
      .filter((member) => member.canRemove)
      .map((member) => member.email)
      .sort()
      .join() === 'a@x.com,b@x.com,m@x.com',
  );
  currentOwner = await admin('GET', '/api/team');
  ok(
    'an admin sees the others but never the owner',
    currentOwner.members.length === 3 &&
      !currentOwner.members.some((member) => member.role === 'owner') &&
      !currentOwner.raw.includes(OWNER),
  );
  ok(
    'an admin may only remove sales partners',
    currentOwner.members
      .filter((member) => member.canRemove)
      .map((member) => member.email)
      .join() === 'm@x.com',
  );
  ok(
    'an admin cannot remove an admin',
    (await admin('POST', '/api/team/remove', { email: 'b@x.com' })).status === 403,
  );
  ok(
    'an admin cannot add an admin',
    (await admin('POST', '/api/team/add', { email: 'c@x.com', role: 'admin' })).status === 403,
  );
  ok(
    'the owner cannot remove their own access',
    (await owner('POST', '/api/team/remove', { email: OWNER })).status === 400,
  );
  ok(
    'the owner can add an admin',
    (await owner('POST', '/api/team/add', { email: 'c@x.com', role: 'admin' })).status === 200 &&
      (await owner('GET', '/api/team')).members.some(
        (member) => member.email === 'c@x.com' && member.role === 'admin',
      ),
  );
  ok(
    'and take access away from an admin',
    (await owner('POST', '/api/team/remove', { email: 'c@x.com' })).status === 200,
  );

  // ---- sales access screen
  currentOwner = await mgr('GET', '/api/perms');
  ok(
    'a sales partner cannot open the Access screen',
    currentOwner.status === 403 &&
      (await mgr('PUT', '/api/perms', { perms: { update: false } })).status === 403,
  );
  currentOwner = await admin('GET', '/api/perms');
  ok(
    'an admin only sees sales partners on the Access screen',
    currentOwner.roles.length === 1 &&
      currentOwner.roles[0].role === 'manager' &&
      !currentOwner.perms.admin,
  );
  const keys = currentOwner.groups.flatMap((group) => group.items.map((item) => item.key));
  ok(
    'admins see what can be switched and everything starts on',
    keys.length >= 10 &&
      keys.every((name) => currentOwner.perms.manager[name] === true) &&
      !currentOwner.raw.includes(OWNER),
  );
  ok(
    'an admin cannot change what admins may do',
    (await admin('PUT', '/api/perms', { role: 'admin', perms: { update: false } })).status === 403,
  );
  currentOwner = await admin('PUT', '/api/perms', {
    perms: { update: false, billing: false, nonsense: false },
  });
  ok(
    'admins can switch things off for sales partners, unknown names are ignored',
    currentOwner.perms.update === false &&
      currentOwner.perms.billing === false &&
      currentOwner.perms.nonsense === undefined &&
      currentOwner.perms.onboard === true,
  );
  currentOwner = await mgr('POST', '/api/customers/salesshop/update', {});
  ok('a switched-off kind of change is refused', currentOwner.status === 403);
  currentOwner = await mgr('POST', '/api/customers/salesshop/support', { support_name: 'X' });
  ok('everything else still goes for approval', currentOwner.needsApproval === true);
  ok(
    'invoices are hidden from them when switched off',
    (await mgr('GET', '/api/billing')).status === 403,
  );
  currentOwner = await mgr('GET', '/api/me');
  ok(
    'the sales partner is told what they can do',
    currentOwner.can.update === false && currentOwner.can.support === true,
  );
  await owner('PUT', '/api/perms', { perms: { update: true, billing: true } });
  ok(
    'switched back on, it works again',
    (await mgr('POST', '/api/customers/salesshop/update', {})).needsApproval === true &&
      (await mgr('GET', '/api/billing')).status === 200,
  );

  // ---- the owner can also limit admins
  currentOwner = await owner('GET', '/api/perms');
  ok(
    'the owner sees admins and sales partners on the Access screen',
    currentOwner.roles.map((role) => role.role).join() === 'admin,manager' &&
      currentOwner.perms.admin.billing === true,
  );
  await owner('PUT', '/api/perms', { role: 'admin', perms: { billing: false } });
  currentOwner = await admin('GET', '/api/billing');
  ok('a kind of work switched off for admins is refused', currentOwner.status === 403);
  ok(
    'the refusal does not say who decided',
    !currentOwner.raw.toLowerCase().includes('owner') &&
      currentOwner.raw.includes('do not have access'),
  );
  ok(
    'what admins can still do keeps working',
    (await admin('GET', '/api/customers')).status === 200,
  );
  ok(
    'admins are told what they can do, and still change sales partner access',
    (await admin('GET', '/api/me')).can.billing === false &&
      (await admin('PUT', '/api/perms', { perms: { update: true } })).status === 200,
  );
  await owner('PUT', '/api/perms', { role: 'admin', perms: { billing: true } });
  ok(
    'switched back on, admins can open it again',
    (await admin('GET', '/api/billing')).status === 200,
  );

  // ---- nothing the admins can read names the owner
  const looked = [
    await admin('GET', '/api/team'),
    await admin('GET', '/api/approvals'),
    await admin('GET', '/api/contracts'),
    await admin('GET', '/api/contracts/adminshop'),
    await admin('GET', '/api/activity'),
    await admin('GET', '/api/audit'),
    await admin('GET', '/api/billing'),
    await admin('GET', '/api/perms'),
    await admin('GET', '/api/me'),
    await admin('GET', '/api/jobs'),
    await admin('GET', '/api/customers'),
    await mgr('GET', '/api/approvals'),
    await mgr('GET', '/api/contracts'),
    await mgr('GET', '/api/activity'),
  ];
  ok(
    "no screen an admin or sales partner can open contains the owner's email",
    looked.every((item) => !item.raw.includes(OWNER)),
    `screen ${looked.findIndex((item) => item.raw.includes(OWNER))}: ${(looked.find((item) => item.raw.includes(OWNER))?.raw || '').slice(0, 500)}`,
  );

  // ---- when there is no admin the owner approves, and appears as "An admin"
  await owner('POST', '/api/team/remove', { email: 'a@x.com' });
  await owner('POST', '/api/team/remove', { email: 'b@x.com' });
  currentOwner = await mgr('POST', '/api/customers/salesshop/support', { support_name: 'Y' });
  ok(
    'with no admin the owner is asked, shown as "An admin" to the sales partner',
    currentOwner.approval.waitingFor.join() === 'An admin' && !currentOwner.raw.includes(OWNER),
  );
  const bid = currentOwner.approval.id;
  currentOwner = await owner('POST', `/api/approvals/${bid}/vote`, {
    vote: 'approve',
    note: 'fine',
  });
  ok(
    'the owner can approve',
    currentOwner.approval.status === 'approved' ||
      currentOwner.approval.status === 'running' ||
      currentOwner.approval.status === 'done' ||
      currentOwner.approval.status === 'failed',
  );
  currentOwner = await mgr('GET', '/api/approvals');
  const seen = currentOwner.approvals.find((approval) => approval.id === bid);
  ok(
    'the sales partner sees "An admin" approved it, never the name',
    seen.votes.length === 1 &&
      seen.votes[0].email === 'An admin' &&
      !currentOwner.raw.includes(OWNER),
  );
  currentOwner = await owner('GET', '/api/approvals');
  ok(
    'the owner sees their own name',
    currentOwner.approvals.find((approval) => approval.id === bid).votes[0].email === OWNER,
  );

  console.log(`\nowner: ${count} checks passed`);
} catch (error) {
  console.error('\nFAILED:', error.message, '\n', stderr.join('').slice(-1500));
  process.exitCode = 1;
} finally {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
}
