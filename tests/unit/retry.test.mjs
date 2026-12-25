// node tests/unit/retry.test.mjs : the retry helper used when the image push to Cloudflare's registry times out.
import assert from 'node:assert/strict';
import { isTransient, withRetries } from '../../scripts/lib/retry.mjs';

let count = 0;
const ok = (name) => console.log(`  ok ${name}`);
const nowait = { sleeper: async () => {}, log: () => {} };

for (const item of [
  'failed to push: Head "https://registry.cloudflare.com/v2/x": net/http: timeout awaiting response headers',
  'read tcp: connection reset by peer',
  'unexpected EOF',
  '✘ [ERROR] fetch failed',
  'received unexpected HTTP status: 503 Service Unavailable',
])
  assert.ok(isTransient(new Error(item)), item);
ok('timeouts, resets, EOF and 5xx count as transient');
for (const item of [
  'Authentication error [code: 10000]',
  'Docker is not running',
  'Invalid binding CONSOLE',
])
  assert.ok(!isTransient(new Error(item)), item);
ok('login and config errors are not retried');

count = 0;
assert.equal(
  await withRetries(async () => {
    if (++count < 3) throw new Error('net/http: timeout awaiting response headers');
    return 'done';
  }, nowait),
  'done',
);
assert.equal(count, 3);
ok('retries until it works');

count = 0;
await assert.rejects(
  withRetries(async () => {
    count++;
    throw new Error('Authentication error');
  }, nowait),
  /Authentication/,
);
assert.equal(count, 1);
ok('a real error stops at once');

count = 0;
await assert.rejects(
  withRetries(
    async () => {
      count++;
      throw new Error('timeout awaiting response headers');
    },
    { ...nowait, tries: 4 },
  ),
  /timeout/,
);
assert.equal(count, 4);
ok('gives up after the set number of tries');

const waits = [];
await withRetries(
  async (key) => {
    if (key < 4) throw new Error('timeout');
  },
  { log: () => {}, sleeper: async (ms) => waits.push(ms), wait: 20000 },
);
assert.deepEqual(waits, [20000, 40000, 60000]);
ok('waits longer each time');
console.log('retry: 6 checks passed');
