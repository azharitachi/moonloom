// Every lowercase tag in the web code must be a real HTML or SVG element. A rename that also hit tag names once turned <a>, <b>,
// <i> and <span> into <value>, <item>, <index>: links stopped linking and report bars lost their width, with no error anywhere.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const KNOWN = new Set(
  `a abbr article aside b blockquote body br button canvas caption circle clipPath code col colgroup datalist dd defs details dialog
  div dl dt ellipse em fieldset figcaption figure footer form g h1 h2 h3 h4 h5 h6 header hr i iframe img input kbd label legend li
  line linearGradient link main mark mask nav ol optgroup option output p path pattern picture polygon polyline pre progress q
  radialGradient rect s section select small source span stop strong sub summary sup svg table tbody td template text textarea
  tfoot th thead time title tr tspan u ul use video wbr`.split(/\s+/),
);
const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return path.endsWith('.jsx') ? [path] : [];
  });

const unknown = [];
for (const file of files(new URL('../../web/src', import.meta.url).pathname)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, number) => {
      for (const [, tag] of line.matchAll(/<([a-z][A-Za-z0-9]*)(?=[\s>/])/g))
        if (!KNOWN.has(tag)) unknown.push(`${file}:${number + 1} <${tag}>`);
    });
}
assert.deepEqual(unknown, [], `not HTML or SVG elements:\n${unknown.join('\n')}`);
console.log('  ok every tag in the web code is a real element');
