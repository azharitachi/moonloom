// The commissions of a month as each person may see them: the owner and admins see every figure, a sales partner only their own,
// and nobody is told about the owner.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

Object.assign(process.env, {
  CONSOLE_DB_FILE: join(mkdtempSync(join(tmpdir(), 'comroute-')), 'console.db'),
  MOONLOOM_OWNER: 'owner@x.com',
});
const db = await import('../../scripts/lib/db.mjs');
const ct = await import('../../console/server/lib/contracts.mjs');
const { actorStore } = await import('../../console/server/lib/actor.mjs');
const { billingRoutes } = await import('../../console/server/routes/billing.mjs');
const { TERMS } = await import('../contract-terms.mjs');

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);

db.put('team', 'a@x.com', { role: 'admin', hash: 'x', added: '' });
db.put('team', 'p@x.com', { role: 'manager', hash: 'x', added: '' });
db.put('team', 'q@x.com', { role: 'manager', hash: 'x', added: '' });
const store = (slug, name, createdBy, createdByRole) =>
  db.put('customer', slug, {
    slug,
    name,
    driver: 'd1',
    remote: true,
    d1Name: slug,
    createdBy,
    createdByRole,
  });
store('partnered', 'Partnered', 'p@x.com', 'manager');
store('adminned', 'Adminned', 'a@x.com', 'admin');
store('theirs', 'Theirs', 'q@x.com', 'manager');
const today = new Date().toISOString().slice(0, 10);
const terms = (extra) => ct.cleanTerms({ ...TERMS, startDate: today, ...extra });
ct.save(
  ct.build({
    store: 'Partnered',
    slug: 'partnered',
    partner: 'p@x.com',
    terms: terms({ commission: 3, cost: 500, share: 40 }),
  }),
);
ct.save(
  ct.build({
    store: 'Adminned',
    slug: 'adminned',
    circle: ['a@x.com'],
    holder: 'a@x.com',
    terms: terms({ commission: 5, cost: 0, share: 20 }),
  }),
);
ct.save(
  ct.build({
    store: 'Theirs',
    slug: 'theirs',
    partner: 'q@x.com',
    terms: terms({ commission: 2, share: 50 }),
  }),
);

// every store paid Rs. 100,000 this month (two payments of 60,000 and 40,000), and one more invoice that is not paid yet
const thisMonth = new Date().toISOString();
const invoice = (id, slug, status, total) =>
  db.put('invoice', id, {
    id,
    no: `INV-${id}`,
    slug,
    status,
    total,
    issued: thisMonth,
    paid: status === 'paid' ? { at: thisMonth } : null,
  });
for (const slug of ['partnered', 'adminned', 'theirs']) {
  invoice(`${slug}-1`, slug, 'paid', 60000);
  invoice(`${slug}-2`, slug, 'paid', 40000);
  invoice(`${slug}-3`, slug, 'sent', 55000);
}

const as = (email, role) => (path) =>
  actorStore.run({ email, role, via: [] }, () =>
    billingRoutes({
      method: 'GET',
      path: '/api/billing/commissions',
      query: new URLSearchParams(path),
      m: [],
    }),
  );
const owner = as('owner@x.com', 'owner');
const admin = as('a@x.com', 'admin');
const partner = as('p@x.com', 'manager');

const all = await owner('');
const row = (data, slug) => data.rows.find((item) => item.slug === slug);
assert.equal(all.rows.length, 3);
assert.deepEqual(
  ['commission', 'net', 'paid', 'company'].map((key) => row(all, 'partnered')[key]),
  [3000, 2500, 1000, 1500],
);
assert.deepEqual(row(all, 'partnered').brought, {
  kind: 'partner',
  email: 'p@x.com',
  name: 'p@x.com',
});
assert.deepEqual(row(all, 'adminned').brought.kind, 'admin');
assert.equal(row(all, 'adminned').paid, 1000); // 5% of the 100,000 paid = 5,000; 20% of it
ok('the owner sees every store with the split of its commission');

assert.equal(all.summary.paid, 1000 + 1000 + 1000);
assert.deepEqual(all.summary.people.map((person) => [person.email, person.amount]).sort(), [
  ['a@x.com', 1000],
  ['p@x.com', 1000],
  ['q@x.com', 1000],
]);
ok('each person who brought stores in is totalled');

assert.equal(row(all, 'partnered').received, 100000);
assert.equal(row(all, 'partnered').payments, 2);
ok('the commission is worked out on what the store paid, not on an invoice still waiting');

const forAdmin = await admin('');
assert.deepEqual(forAdmin.rows.map((item) => item.slug).sort(), [
  'adminned',
  'partnered',
  'theirs',
]);
ok('an admin sees the stores they may see');

const mine = await partner('');
assert.deepEqual(
  mine.rows.map((item) => item.slug),
  ['partnered'],
);
assert.equal(mine.rows[0].paid, 1000);
for (const hidden of ['cost', 'net', 'company', 'gap'])
  assert.ok(!(hidden in mine.rows[0]), `partner must not see ${hidden}`);
assert.deepEqual(mine.summary.people, []);
assert.ok(!/owner/i.test(JSON.stringify(mine)), 'nobody below the owner is told about the owner');
ok('a sales partner sees only their own store and their own share, never the company cost');

const old = await owner('month=2020-01');
assert.equal(old.rows.length, 0);
assert.equal(old.month, '2020-01');
ok('a month before the contracts began has no rows');

store('quiet', 'Quiet', 'a@x.com', 'admin');
ct.save(
  ct.build({
    store: 'Quiet',
    slug: 'quiet',
    circle: ['a@x.com'],
    holder: 'a@x.com',
    terms: terms({ commission: 3, cost: 500 }),
  }),
);
const withQuiet = await owner('');
assert.deepEqual(
  ['received', 'commission', 'paid', 'gap'].map((key) => row(withQuiet, 'quiet')[key]),
  [0, 0, 0, 500],
);
assert.equal(withQuiet.summary.paid, all.summary.paid);
ok('a store that paid nothing this month is listed with its cost uncovered and nobody paid');
console.log(`commission routes: ${count} checks passed`);
