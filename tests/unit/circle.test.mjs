// A store an admin brings in belongs to the admins there were at the time: who sees it, who signs its contract.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

Object.assign(process.env, {
  CONSOLE_DB_FILE: join(mkdtempSync(join(tmpdir(), 'circle-')), 'console.db'),
});
const ct = await import('../../console/server/lib/contracts.mjs');

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);
const admins = ['a@x.com', 'b@x.com', 'late@x.com'];

const plain = ct.build({ store: 'Plain', slug: 'plain', partner: 'p@x.com' });
assert.deepEqual(ct.required(plain, admins), ['p@x.com', ...admins]);
ok('an ordinary store: its partner and every admin sign');

const mine = ct.build({ store: 'Mine', slug: 'mine', circle: ['A@x.com'], holder: 'A@x.com' });
assert.deepEqual(mine.circle, ['a@x.com']);
assert.equal(mine.holder, 'a@x.com');
assert.deepEqual(ct.required(mine, admins), ['a@x.com']);
ok('a store an admin brought in: only the admins of that moment sign');

assert.ok(ct.circleAllows(mine, 'a@x.com', 'admin'));
assert.ok(!ct.circleAllows(mine, 'late@x.com', 'admin'));
assert.ok(ct.circleAllows(mine, 'owner@x.com', 'owner'));
assert.ok(ct.circleAllows(plain, 'late@x.com', 'admin'));
assert.ok(ct.circleAllows(null, 'late@x.com', 'admin'));
ok('a later admin is kept out; the owner and every ordinary store are not affected');

const joined = ct.addToCircle(mine, 'Late@x.com');
assert.deepEqual(ct.required(joined, admins), ['a@x.com', 'late@x.com']);
assert.ok(ct.circleAllows(joined, 'late@x.com', 'admin'));
assert.deepEqual(ct.addToCircle(joined, 'late@x.com').circle, ['a@x.com', 'late@x.com']);
ok('an admin who accepts an invitation joins once, then sees the store and signs');

assert.deepEqual(ct.required(mine, ['b@x.com']), []);
ok('if every admin of the store has gone nobody is asked to sign (the owner looks after it)');

const handed = {
  ...mine,
  partner: 'p@x.com',
  handover: { from: 'p@x.com', to: 'q@x.com', signatures: [] },
};
assert.deepEqual(ct.handoverProgress(handed, admins).need, ['p@x.com', 'q@x.com', 'a@x.com']);
ok('a handover of such a store is signed by its own admins only');
console.log(`circle: ${count} checks passed`);
