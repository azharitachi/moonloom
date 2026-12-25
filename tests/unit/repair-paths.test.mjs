// A store made by an older version has a settings file pointing at files that moved; update must point it at where they are now.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root } from '../../scripts/lib/subscription-core.mjs';
import { repairPaths } from '../../scripts/lib/ops/publish.mjs';

const name = 'wrangler.repair-test.toml';
const file = join(root, name);
test.after(() => rmSync(file, { force: true }));

test('an old entry file and shop folder are pointed at the current ones', () => {
  writeFileSync(file, 'name = "x"\nmain = "src/index.js"\n[assets]\ndirectory = "./old-dist"\n');
  const said = [];
  repairPaths(name, (line) => said.push(line));
  const toml = readFileSync(file, 'utf8');
  assert.match(toml, /^main = "api\/index.js"/m);
  assert.match(toml, /^directory = "\.\/web\/dist"/m);
  assert.equal(said.length, 2);
});

test('a file that already points at the right place is left alone', () => {
  const same = readFileSync(join(root, 'wrangler.toml'), 'utf8');
  writeFileSync(file, same);
  const said = [];
  repairPaths(name, (line) => said.push(line));
  assert.equal(readFileSync(file, 'utf8'), same);
  assert.deepEqual(said, []);
});
