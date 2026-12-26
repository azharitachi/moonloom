// node tests/unit/contractterms.test.mjs : the details typed into a store's contract: checks, monthly charge, dates and the wording they fill.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as rich from '../../scripts/lib/richtext.mjs';
import { TERMS as TYPED } from '../contract-terms.mjs';

Object.assign(process.env, {
  CONSOLE_DB_FILE: join(mkdtempSync(join(tmpdir(), 'terms-')), 'console.db'),
});
const { DEFAULT_CONTRACT, build, cleanTerms, money } =
  await import('../../console/server/lib/contracts.mjs');

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};
const bad = (input, pattern) => assert.throws(() => clean({ ...TERMS, ...input }), pattern);
const clean = (input, options = {}) => cleanTerms(input, { now: NOW, ...options });
const NOW = new Date('2026-12-06T10:00:00Z');
const TERMS = { ...TYPED, startDate: '2026-12-06' };

ok('the monthly charge is the sum of rate times quantity', () => {
  const terms = clean(
    {
      ...TERMS,
      package: [
        { label: 'Store', rate: 5000 },
        { label: 'Cashiers', rate: '500', qty: 3 },
      ],
    },
    { now: NOW },
  );
  assert.equal(terms.monthly, 6500);
  assert.deepEqual(
    terms.package.map((item) => item.amount),
    [5000, 1500],
  );
});
ok('a trial moves the first charge; no trial charges from the start', () => {
  const trial = clean({ ...TERMS, trialDays: 14 });
  assert.equal(trial.trialEnds, '2026-12-20');
  assert.equal(trial.chargesFrom, '2026-12-20');
  assert.equal(clean(TERMS).chargesFrom, '2026-12-06');
});
ok('the end date is optional but cannot come before the trial ends', () => {
  assert.equal(clean(TERMS).endDate, '');
  assert.equal(clean({ ...TERMS, endDate: '2027-12-06' }).endDate, '2027-12-06');
  bad({ trialDays: 30, endDate: '2026-12-20' }, /end date must be after/);
});
ok('a CNIC is written with dashes and an NTN is accepted', () => {
  assert.equal(clean({ ...TERMS, ownerId: '3520112345671' }).owner.id, '35201-1234567-1');
  assert.equal(clean({ ...TERMS, ownerId: '1234567' }).owner.id, '1234567');
  bad({ ownerId: '123' }, /CNIC/);
});
ok('missing or wrong details are refused in plain words', () => {
  bad({ ownerName: '' }, /name/);
  bad({ ownerPhone: '12' }, /Pakistani number/);
  bad({ ownerPhone: '0300 12345' }, /Pakistani number/);
  bad({ commission: 120 }, /commission/);
  bad({ package: [], commission: 0 }, /charge something/);
  bad({ package: [{ label: 'Store', rate: -1 }] }, /rate/);
  bad({ package: [{ label: 'Store', rate: 10, qty: 1.5 }] }, /whole number/);
});
ok('a phone number is stored the way it is formatted', () => {
  assert.equal(clean({ ...TERMS, ownerPhone: '+923001234567' }).owner.phone, '+92 300 1234567');
  assert.equal(clean({ ...TERMS, ownerPhone: '03001234567' }).owner.phone, '0300 1234567');
});
ok('every field has a limit and the limits are enforced', () => {
  bad({ ownerName: 'x'.repeat(81) }, /name/);
  bad({ ownerAddress: 'x'.repeat(201) }, /address/);
  bad({ package: [{ label: 'x'.repeat(61), rate: 1 }] }, /Package item 1/);
  bad({ package: [{ label: 'Store', rate: 10000001 }] }, /rate/);
  bad({ package: [{ label: 'Store', rate: 1, qty: 10001 }] }, /quantity/);
  bad({ package: Array.from({ length: 13 }, () => ({ label: 'Item', rate: 1 })) }, /12 items/);
  bad({ commission: 100.5 }, /commission/);
  bad({ trialDays: 366 }, /trial/);
  bad({ startDate: '2020-01-01' }, /start date must be within/);
  bad({ startDate: '2030-01-01' }, /start date must be within/);
  bad({ endDate: '2040-01-01' }, /10 years at most/);
  assert.equal(clean({ ...TERMS, commission: 100, trialDays: 365 }).commission, 100);
});
ok('a store may pay commission only', () => {
  const terms = clean({ ...TERMS, package: [], commission: 5 });
  assert.equal(terms.monthly, 0);
  const text = build({
    store: 'A',
    slug: 'a',
    company: 'Co',
    terms,
    tpl: { ...DEFAULT_CONTRACT, version: 1 },
  }).text;
  assert.match(text, /no fixed package, commission only/);
  assert.match(text, /nothing \(no monthly charge\)/);
});
ok('the contract text carries every figure and keeps them in its fingerprint', () => {
  const terms = clean({ ...TERMS, trialDays: 7, endDate: '2027-06-01' });
  const made = (extra) =>
    build({
      store: 'Acme',
      slug: 'acme',
      company: 'Co',
      terms: extra || terms,
      tpl: { ...DEFAULT_CONTRACT, version: 1 },
      now: NOW,
    });
  const contract = made();
  for (const piece of [
    'Ali Raza',
    '35201-1234567-1',
    '0300 1234567',
    '12 Mall Road, Lahore',
    '3%',
    'Rs. 5,000 per month',
    'ends on 2027-06-01',
    'ending on 2026-12-13',
  ])
    assert.ok(contract.text.includes(piece), `missing: ${piece}`);
  assert.doesNotMatch(contract.text, /\{[a-z_]+\}/, 'a field was left unfilled');
  assert.notEqual(made({ ...terms, commission: 4 }).hash, contract.hash);
});
ok('values cannot add markup to formatted wording', () => {
  const terms = clean({ ...TERMS, ownerName: 'Ali <b>Raza</b>' });
  const out = rich.fill('<p>{owner_name}</p>', { owner_name: terms.owner.name });
  assert.equal(out, '<p>Ali &lt;b&gt;Raza&lt;/b&gt;</p>');
});
ok('money is written with thousands separators and the shop currency', () => {
  assert.equal(money(1234567.5), 'Rs. 1,234,567.5');
  assert.equal(money(500, 'PKR'), 'PKR 500');
});
console.log(`contract terms: ${count} checks passed`);
