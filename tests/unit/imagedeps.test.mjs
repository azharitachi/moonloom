// node tests/unit/imagedeps.test.mjs : the online Console image installs only `dependencies` (npm ci --omit=dev, see console/Dockerfile).
// Every package that the Console's own code imports must be one of them, or the container would fail when it starts.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const { dependencies } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const DEV_ONLY_SCRIPTS = new Set(['scripts/audit-calls.mjs']); // run by hand on a computer with the dev tools, never by the Console

const files = (dir) =>
  readdirSync(join(root, dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) return name === 'ui' ? [] : files(path);
    return /\.(mjs|js)$/.test(name) ? [path] : [];
  });
const packageOf = (specifier) =>
  specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];

const missing = [];
for (const file of ['console/server', 'scripts', 'api', 'cloud'].flatMap(files)) {
  if (DEV_ONLY_SCRIPTS.has(file)) continue;
  const text = readFileSync(join(root, file), 'utf8');
  for (const [, specifier] of text.matchAll(
    /(?:from\s+|import\s*\(\s*)['"]([@a-z0-9][\w@:./-]*)['"]/g,
  )) {
    const name = packageOf(specifier);
    if (
      name.includes(':') || // node: and cloudflare: are built in
      builtinModules.includes(name) ||
      name in dependencies
    )
      continue;
    missing.push(`${file} imports "${name}", which is not in dependencies`);
  }
}
assert.deepEqual(missing, [], missing.join('\n'));
console.log('image dependencies: every package the Console imports is installed in the image');
