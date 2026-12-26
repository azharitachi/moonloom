// node tests/unit/commissions.test.mjs : the commission of a month, what each person gets, and who brought a store in
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TERMS as TYPED } from '../contract-terms.mjs';

Object.assign(process.env, {
  CONSOLE_DB_FILE: join(mkdtempSync(join(tmpdir(), 'commission-')), 'console.db'),
});
const { broughtBy, cleanTerms } = await import('../../console/server/lib/contracts.mjs');
const { monthRange, receivedIn, runsIn, split, statement } =
  await import('../../console/server/lib/commissions.mjs');

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};
const NOW = new Date('2026-12-06T10:00:00Z');
const terms = (extra) => cleanTerms({ ...TYPED, startDate: '2026-12-06', ...extra }, { now: NOW });
const partner = { kind: 'partner', email: 'p@x.com' };

ok('the company cost comes off the commission first, then the introducer gets their share', () => {
  // the store paid Rs. 100,000 at 3% = 3,000; cost 500 -> 2,500 left; the partner gets 40% = 1,000; the company keeps 1,500
  const row = split(terms({ commission: 3, cost: 500, share: 40 }), partner, {
    payments: 1,
    received: 100000,
  });
  assert.deepEqual(
    [row.commission, row.cost, row.net, row.paid, row.company, row.gap],
    [3000, 500, 2500, 1000, 1500, 0],
  );
});
ok(
  'when the commission does not cover the cost nobody is paid and the company bears the gap',
  () => {
    const row = split(terms({ commission: 1, cost: 500, share: 40 }), partner, {
      payments: 1,
      received: 20000,
    });
    assert.deepEqual(
      [row.commission, row.net, row.paid, row.company, row.gap],
      [200, 0, 0, 0, 300],
    );
  },
);
ok('a store the company brought in shares with nobody, whatever share was typed', () => {
  const row = split(
    terms({ commission: 3, share: 90 }),
    { kind: 'company', email: '' },
    { payments: 1, received: 10000 },
  );
  assert.deepEqual([row.paid, row.company], [0, 300]);
});
ok('a month with no payments is all zero and costs the company its cost', () => {
  const row = split(terms({ commission: 3, cost: 500, share: 40 }), partner, {
    payments: 0,
    received: 0,
  });
  assert.deepEqual([row.commission, row.paid, row.gap], [0, 0, 500]);
});
ok('shares and company amounts always add back up to what was left, to the paisa', () => {
  const row = split(terms({ commission: 3.3, cost: 12.34, share: 33.33 }), partner, {
    payments: 3,
    received: 77777.77,
  });
  assert.equal(Math.round((row.paid + row.company) * 100), Math.round(row.net * 100));
});
ok(
  'who brought the store in: a sales partner, else the admin it belongs to, else the company',
  () => {
    assert.deepEqual(broughtBy({ partner: 'p@x.com', holder: 'a@x.com' }), partner);
    assert.deepEqual(broughtBy({ partner: '', holder: 'a@x.com' }), {
      kind: 'admin',
      email: 'a@x.com',
    });
    assert.deepEqual(broughtBy({ partner: '', holder: '' }), { kind: 'company', email: '' });
  },
);
ok('the statement adds the stores up and totals each person', () => {
  const row = (email, kind, extra) => ({
    ...split(
      terms({ commission: 3, cost: 500, share: 40 }),
      { kind, email },
      { payments: 1, ...extra },
    ),
    brought: { kind, email },
  });
  const sum = statement([
    row('p@x.com', 'partner', { received: 100000 }),
    row('p@x.com', 'partner', { received: 100000 }),
    row('a@x.com', 'admin', { received: 200000 }),
  ]);
  assert.equal(sum.received, 400000);
  assert.equal(sum.paid, 1000 + 1000 + 2200);
  assert.deepEqual(
    sum.people.map((person) => [person.email, person.stores, person.amount]),
    [
      ['a@x.com', 1, 2200],
      ['p@x.com', 2, 2000],
    ],
  );
  assert.equal(Math.round((sum.paid + sum.company) * 100), Math.round(sum.net * 100));
});
ok('what a store paid in a month: its paid invoices, by the day the payment came in', () => {
  const range = monthRange('2026-12');
  const inv = (slug, status, at, total) => ({ slug, status, total, paid: at ? { at } : null });
  const list = [
    inv('a', 'paid', '2026-12-01T12:00:00Z', 5000),
    inv('a', 'paid', '2026-12-31T12:00:00Z', 2500.5),
    inv('a', 'paid', '2026-11-30T12:00:00Z', 9999), // last month
    inv('a', 'paid', '2027-01-01T12:00:00Z', 9999), // next month
    inv('a', 'sent', '', 7000), // not paid yet
    inv('a', 'cancelled', '', 7000),
    inv('b', 'paid', '2026-12-10T12:00:00Z', 1234), // another store
  ];
  assert.deepEqual(receivedIn(list, 'a', range), { payments: 2, received: 7500.5 });
  assert.deepEqual(receivedIn(list, 'nobody', range), { payments: 0, received: 0 });
});
ok('months: a valid one is used, anything else is this month, December rolls into January', () => {
  assert.deepEqual(monthRange('2026-12'), {
    month: '2026-12',
    from: '2026-12-01',
    to: '2027-01-01',
  });
  assert.equal(monthRange('nonsense', NOW).month, '2026-12');
  assert.equal(monthRange('2026-13', NOW).month, '2026-12');
});
ok('a contract counts in a month only while it runs', () => {
  const range = monthRange('2026-12');
  const run = (extra, start = '2026-12-06') =>
    runsIn({ terms: { startDate: start, endDate: '' }, ...extra }, range);
  assert.equal(run({}), true);
  assert.equal(run({}, '2027-01-01'), false); // starts next month
  assert.equal(run({ endedAt: '2026-11-20T00:00:00Z' }, '2026-01-01'), false); // ended before
  assert.equal(run({ endedAt: '2026-12-10T00:00:00Z' }, '2026-01-01'), true);
  assert.equal(runsIn({ terms: null }, range), false);
});
ok('the typed share and cost are checked', () => {
  assert.throws(() => terms({ share: 101 }), /share/i);
  assert.throws(() => terms({ cost: -1 }), /cost/i);
  assert.equal(terms({}).share, 0);
  assert.equal(terms({ cost: '12.345' }).cost, 12.35);
});
console.log(`commissions: ${count} checks passed`);
