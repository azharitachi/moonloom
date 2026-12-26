// node tests/unit/files.test.mjs : reading a file that may not exist, and replacing a settings file in one step.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readTextIfExists, writeTextAtomic } from '../../scripts/lib/files.mjs';

const dir = mkdtempSync(join(tmpdir(), 'files-test-'));
let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};

try {
  const file = join(dir, 'wrangler.toml');
  ok('a missing file reads as null, not as an error', () =>
    assert.equal(readTextIfExists(file), null),
  );
  ok('a folder is still an error', () => assert.throws(() => readTextIfExists(dir)));
  ok('writing creates the file', () => {
    writeTextAtomic(file, 'a = 1\n');
    assert.equal(readTextIfExists(file), 'a = 1\n');
  });
  ok('writing again replaces the whole text', () => {
    writeTextAtomic(file, 'b = 2\n');
    assert.equal(readFileSync(file, 'utf8'), 'b = 2\n');
  });
  ok('no temporary file is left behind', () =>
    assert.deepEqual(readdirSync(dir), ['wrangler.toml']),
  );
  ok('a failed write leaves the old file and no temporary file', () => {
    const missingFolder = join(dir, 'nope', 'x.toml');
    assert.throws(() => writeTextAtomic(missingFolder, 'x'));
    assert.deepEqual(readdirSync(dir), ['wrangler.toml']);
    assert.equal(readFileSync(file, 'utf8'), 'b = 2\n');
  });
  ok('many writes in a row always leave a complete file', () => {
    for (let round = 0; round < 50; round += 1) {
      writeTextAtomic(file, `n = ${round}\n${'x'.repeat(5000)}\n`);
      assert.match(readFileSync(file, 'utf8'), new RegExp(`^n = ${round}\\n`));
    }
    writeFileSync(file, 'done');
  });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`${count} checks passed`);
