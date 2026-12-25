// console/console.config.json: how often the Console page asks for news. Bad values fall back to the default.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pollingConfig, POLLING_DEFAULTS } from '../../console/server/console-config.mjs';

const shipped = JSON.parse(
  readFileSync(new URL('../../console/console.config.json', import.meta.url), 'utf8'),
);
const got = pollingConfig();
assert.deepEqual(
  Object.keys(shipped.polling).sort(),
  Object.keys(POLLING_DEFAULTS).sort(),
  'file and defaults list the same names',
);
assert.equal(got.jobStatus, 5000, 'a running task is asked about every 5 seconds');
for (const [name, value] of Object.entries(got))
  assert.ok(value >= 1000, `${name} is at least 1 second`);
console.log('  ok console.config.json is complete and sane');
