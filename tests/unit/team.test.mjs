import assert from 'node:assert/strict';
import { JobLocks, LockError } from '../../console/server/lib/joblocks.mjs';
import * as team from '../../scripts/lib/team.mjs';

import { summarize, monthsBetween, fetchCosts } from '../../console/server/lib/cfcost.mjs';
import { estimate } from '../../console/server/lib/cfestimate.mjs';
import * as rich from '../../scripts/lib/richtext.mjs';
import * as CT from '../../console/server/lib/contracts.mjs';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};

// ---- job locks
ok('two different stores run together', () => {
  const line = new JobLocks();
  line.acquire(1, 'Update A', 'a');
  line.acquire(2, 'Update B', 'b');
  assert.equal(line.list().length, 2);
});
ok('same store is refused', () => {
  const line = new JobLocks();
  line.acquire(1, 'Update A', 'a');
  assert.throws(() => line.acquire(2, 'Limits A', 'a'), LockError);
});
ok('whole-console task waits for everything and blocks everything', () => {
  const line = new JobLocks();
  line.acquire(1, 'Update A', 'a');
  assert.throws(() => line.acquire(2, 'All', '*'), LockError);
  line.release(1);
  line.acquire(2, 'All', '*');
  assert.throws(() => line.acquire(3, 'B', 'b'), LockError);
  assert.equal(line.on('b').title, 'All');
});

// ---- classification
ok('classify', () => {
  assert.equal(team.classify('GET', '/api/customers'), 'read');
  assert.equal(team.classify('GET', '/api/billing'), 'read');
  assert.equal(team.classify('GET', '/api/billing/cloudflare'), 'deny');
  assert.equal(team.classify('POST', '/api/billing/invoices'), 'deny');
  assert.equal(team.classify('GET', '/api/customers/acme/env'), 'deny');
  assert.equal(team.classify('POST', '/api/customers/acme/update'), 'approval');
  assert.equal(team.classify('POST', '/api/customers/acme/preview'), 'read');
  assert.equal(team.classify('POST', '/api/customers/acme/delete'), 'deny');
  assert.equal(team.classify('POST', '/api/settings'), 'deny');
  assert.equal(team.classify('POST', '/api/team/add'), 'deny');
  assert.equal(team.classify('POST', '/api/onboard'), 'approval');
  assert.equal(team.classify('POST', '/api/approvals/x/vote'), 'free');
  assert.equal(team.classify('GET', '/api/me'), 'free');
});
ok('describe + storeOf + summarize hides secrets', () => {
  assert.equal(
    team.describeAction('POST', '/api/customers/acme/update', {}, () => 'Acme'),
    'Update Acme',
  );
  assert.equal(team.storeOf('/api/customers/acme/limits'), 'acme');
  assert.equal(team.storeOf('/api/onboard'), '');
  const summarizeBody = team.summarizeBody({
    name: 'X',
    adminPassword: 'p',
    apiToken: 't',
    products: 100,
    list: [1, 2],
  });
  assert.deepEqual(
    summarizeBody.map((item) => item[0]),
    ['name', 'products', 'list'],
  );
  assert.equal(summarizeBody[2][1], '2 items');
});

// ---- approvals
const admins = ['o@x.com', 'a@x.com'];
const mk = () =>
  team.newApproval({
    id: 'p1',
    title: 't',
    method: 'POST',
    path: '/api/customers/acme/update',
    by: 'm@x.com',
  });
ok('needs every approver', () => {
  let castVote = team.castVote(mk(), admins, { email: 'o@x.com', role: 'owner', vote: 'approve' });
  assert.equal(castVote.status, 'pending');
  assert.deepEqual(team.tally(castVote, admins).waitingFor, ['a@x.com']);
  castVote = team.castVote(castVote, admins, { email: 'a@x.com', role: 'admin', vote: 'approve' });
  assert.equal(castVote.status, 'approved');
});
ok('one rejection rejects', () => {
  const castVote = team.castVote(mk(), admins, {
    email: 'a@x.com',
    role: 'admin',
    vote: 'reject',
    note: 'no',
  });
  assert.equal(castVote.status, 'rejected');
});
ok('managers and strangers cannot vote; no double vote; no vote after decision', () => {
  assert.throws(
    () => team.castVote(mk(), admins, { email: 'm@x.com', role: 'manager', vote: 'approve' }),
    team.TeamError,
  );
  assert.throws(
    () => team.castVote(mk(), admins, { email: 'z@x.com', role: 'admin', vote: 'approve' }),
    team.TeamError,
  );
  const castVote = team.castVote(mk(), admins, {
    email: 'o@x.com',
    role: 'owner',
    vote: 'approve',
  });
  assert.throws(
    () => team.castVote(castVote, admins, { email: 'o@x.com', role: 'owner', vote: 'approve' }),
    team.TeamError,
  );
  const currentCastVote = team.castVote(mk(), admins, {
    email: 'o@x.com',
    role: 'owner',
    vote: 'reject',
  });
  assert.throws(
    () =>
      team.castVote(currentCastVote, admins, { email: 'a@x.com', role: 'admin', vote: 'approve' }),
    team.TeamError,
  );
});
ok('late-added admin must approve; removed admin no longer needed', () => {
  const castVote = team.castVote(mk(), admins, {
    email: 'o@x.com',
    role: 'owner',
    vote: 'approve',
  });
  assert.deepEqual(team.tally(castVote, [...admins, 'n@x.com']).waitingFor, ['a@x.com', 'n@x.com']);
  assert.deepEqual(team.tally(castVote, ['o@x.com']).waitingFor, []);
});
ok('only requester cancels', () => {
  assert.throws(() => team.cancel(mk(), 'o@x.com'), team.TeamError);
  assert.equal(team.cancel(mk(), 'M@x.com').status, 'cancelled');
});

// ---- consent
ok('agreement hash changes with text; company filled in', () => {
  const currentAgreement = team.currentAgreement(null, 'Acme Ltd');
  assert.match(currentAgreement.text, /Acme Ltd/);
  const currentCurrentAgreement = team.currentAgreement(
    { title: 'T', text: 'Other {company}', version: 2 },
    'Acme Ltd',
  );
  assert.notEqual(currentAgreement.hash, currentCurrentAgreement.hash);
  assert.equal(currentCurrentAgreement.version, 2);
  assert.equal(currentCurrentAgreement.custom, true);
});
ok('consent needs a typed name to accept, not to decline; acceptance is tied to the hash', () => {
  const ag = team.currentAgreement(null, 'Acme');
  assert.throws(
    () => team.makeConsent({ id: 'c', email: 'm@x.com', name: ' ', accept: true, agreement: ag }),
    team.TeamError,
  );
  const no = team.makeConsent({
    id: 'c0',
    email: 'm@x.com',
    name: '',
    accept: false,
    agreement: ag,
  });
  const yes = team.makeConsent({
    id: 'c1',
    email: 'M@x.com',
    name: '  Sara   Khan ',
    accept: true,
    agreement: ag,
    ip: '1.2.3.4',
  });
  assert.equal(yes.name, 'Sara Khan');
  assert.equal(team.hasAccepted([no], 'm@x.com', ag), false);
  assert.equal(team.hasAccepted([no, yes], 'm@x.com', ag), true);
  const changed = team.currentAgreement({ title: 'T', text: 'new', version: 2 }, 'Acme');
  assert.equal(team.hasAccepted([yes], 'm@x.com', changed), false);
  assert.match(team.consentDocument(yes), /ACCEPTED[\s\S]*Sara Khan/);
});
ok('cloudflare costs add up per month and service', () => {
  const currentSummarize = summarize([
    {
      month: '2026-10',
      rows: [
        { BilledCost: 1.5, ServiceName: 'Workers', BillingCurrency: 'USD' },
        { BilledCost: 0, ServiceName: 'R2' },
      ],
    },
    {
      month: '2026-11',
      rows: [
        { BilledCost: '2.25', ServiceName: 'Workers' },
        { BilledCost: 0.5, ServiceName: 'D1' },
      ],
    },
  ]);
  assert.equal(currentSummarize.total, 4.25);
  assert.deepEqual(
    currentSummarize.months.map((month) => month.cost),
    [1.5, 2.75],
  );
  assert.deepEqual(
    currentSummarize.services.map((service) => service.name),
    ['Workers', 'D1'],
  );
  assert.equal(currentSummarize.currency, 'USD');
  assert.deepEqual(
    monthsBetween('2026-09-15', new Date('2026-11-27')).map((item) => item.month),
    ['2026-09', '2026-10', '2026-11'],
  );
});
const fake = (status, body) => async () => ({ ok: status < 400, status, json: async () => body });
const res403 = await fetchCosts({
  token: 't',
  account: 'a',
  since: '2026-11-01',
  now: new Date('2026-11-27'),
  fetchFn: fake(403, { success: false, errors: [{ message: 'no billing' }] }),
});
ok('a refusal is explained, not hidden', () =>
  assert.ok(!res403.available && /Billing: Read/.test(res403.reason)),
);
ok('cost estimate grows with traffic, is held down by the daily cap, and is never negative', () => {
  const small = estimate({ visitorsPerDay: 100, ordersPerDay: 5, products: 100 });
  const big = estimate({ visitorsPerDay: 20000, ordersPerDay: 800, products: 5000 });
  const capped = estimate({
    visitorsPerDay: 20000,
    ordersPerDay: 800,
    products: 5000,
    maxRequestsPerDay: 10000,
  });
  assert.ok(small.added.total >= 0 && small.added.total < big.added.total);
  assert.ok(capped.usage.capped && capped.added.workers < big.added.workers);
  assert.equal(small.alone.total, 5); // inside the free allowances: only the monthly plan
  assert.ok(big.alone.total > 5);
  assert.equal(estimate({ visitorsPerDay: 'x', ordersPerDay: -3 }).currency, 'USD'); // bad input falls back to defaults
});
ok('formatted text keeps the layout and drops anything unsafe', () => {
  const bad =
    '<h1 onclick="x()">Terms</h1><p style="text-align:center;color:red">Hi <b>there</b></p><script>alert(1)</script><a href="javascript:alert(1)">bad</a><a href="https://a.com">ok</a><img src=x onerror=y><ul><li>one</li></ul><table><tr><td>1</td></tr></table>';
  const sanitize = rich.sanitize(bad);
  assert.ok(
    sanitize.includes('<h1>Terms</h1>') &&
      sanitize.includes('text-align:center') &&
      sanitize.includes('<b>there</b>'),
  );
  assert.ok(
    sanitize.includes('<ul><li>one</li></ul>') &&
      sanitize.includes('<table><tr><td>1</td></tr></table>'),
  );
  assert.ok(!/script|onclick|onerror|javascript:|<img|color:red/.test(sanitize));
  assert.ok(
    sanitize.includes('href="https://a.com"') && sanitize.includes('rel="noopener noreferrer"'),
  );
});
ok('plain text still works, and values filled into formatted text cannot add markup', () => {
  assert.equal(rich.toHtml('one\nline\n\ntwo <b>'), '<p>one<br>line</p><p>two &lt;b&gt;</p>');
  assert.equal(rich.toPlain('<p>A</p><ul><li>x</li></ul>'), 'A\n\n  • x');
  assert.equal(
    rich.fill('<p>{store}</p>', { store: '<i>Acme</i> & Co' }),
    '<p>&lt;i&gt;Acme&lt;/i&gt; &amp; Co</p>',
  );
  assert.equal(rich.fill('Store {store}', { store: 'A & B' }), 'Store A & B');
});
ok(
  'a contract is in force while the store exists, is switched on and has no unpaid invoice',
  () => {
    const build = CT.build({ store: 'A', slug: 'a', company: 'Co' });
    const on = { ok: true, managed: true, active: true };
    assert.equal(CT.standing(build, { exists: true, status: on }).inForce, true);
    assert.equal(CT.standing(build, { exists: true, status: null }).inForce, true); // not known: never ends on a guess
    const off = CT.standing(build, { exists: true, status: { ...on, active: false } });
    assert.ok(!off.inForce && /switched off/.test(off.reason) && !off.final);
    const late = CT.standing(build, { exists: true, status: on, unpaid: true });
    assert.ok(!late.inForce && /invoice has not been paid/.test(late.reason));
    const gone = CT.standing(build, { exists: false, status: on });
    assert.ok(!gone.inForce && gone.final && /deleted/.test(gone.reason));
    const ended = CT.standing(CT.end(build, 'The store was deleted.'), {
      exists: true,
      status: on,
    });
    assert.ok(!ended.inForce && ended.final);
  },
);
ok('a contract is locked when every party has signed, and an ended one cannot be signed', () => {
  const build = CT.build({ store: 'A', slug: 'a', company: 'Co', partner: 'p@x.com' });
  const all = ['a@x.com', 'b@x.com'];
  assert.equal(CT.isLocked(build, all), false);
  const one = CT.sign(build, all, { email: 'p@x.com', name: 'Pat Partner' });
  const two = CT.sign(one, all, { email: 'a@x.com', name: 'Ann Admin' });
  assert.equal(CT.isLocked(two, all), false, 'one signature, or two of three, does not lock it');
  const done = CT.sign(two, all, { email: 'b@x.com', name: 'Bob Admin' });
  assert.ok(done.lockedAt && CT.isLocked(done, all));
  assert.equal(
    CT.isLocked(done, [...all, 'new@x.com']),
    true,
    'an admin added later does not unlock it',
  );
  assert.throws(
    () => CT.sign(CT.end(build, 'x'), all, { email: 'p@x.com', name: 'Pat Partner' }),
    /ended/,
  );
});
console.log(`team: ${count} groups passed`);
