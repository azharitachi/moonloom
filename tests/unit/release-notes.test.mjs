// The release notes are the CHANGELOG section of the version being deployed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sectionFor } from '../../scripts/release-notes.mjs';

let count = 0;
const ok = (match) => console.log(`ok ${(count += 1)} ${match}`);

const log =
  '# Changelog\n\nIntro.\n\n## 1.2.0\n\n- New thing.\n- Other thing.\n\n## 1.1.0\n\n- Old thing.\n';
assert.equal(sectionFor(log, '1.2.0'), '- New thing.\n- Other thing.');
ok('the newest section stops at the next version heading');
assert.equal(sectionFor(log, '1.1.0'), '- Old thing.');
ok('the last section runs to the end of the file');
assert.equal(sectionFor(log, '1.2'), '');
assert.equal(sectionFor(log, '9.9.9'), '');
ok('a version with no section gives nothing, and 1.2 is not 1.2.0');

const real = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
).version;
const notes = sectionFor(
  readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8'),
  real,
);
assert.ok(
  notes.length > 20,
  `CHANGELOG.md needs an entry for ${real}, the version in package.json`,
);
ok('the CHANGELOG has an entry for the version in package.json, so a deploy always has notes');

console.log(`${count} checks passed`);
