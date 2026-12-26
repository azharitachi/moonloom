// `node tests/run-unit.mjs`: runs every unit test in tests/unit one after another and prints a summary.
// The end-to-end browser suite is separate (`node tests/e2e/run.mjs`) because it starts a server and takes about 15 minutes.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const dir = new URL('./unit/', import.meta.url);
const only = process.argv[2]; // optional: part of a file name, e.g. `node tests/run-unit.mjs tax`

// The search-index test runs twice: on SQLite, then on a real Postgres engine.
const runsOf = (file) => (file === 'index.test.mjs' ? [[], ['--pg']] : [[]]);

const results = [];
for (const file of readdirSync(dir).filter(
  (item) => item.endsWith('.test.mjs') && (!only || item.includes(only)),
)) {
  for (const args of runsOf(file)) {
    const label = [file.replace('.test.mjs', ''), ...args].join(' ');
    const started = Date.now();
    const run = spawnSync(process.execPath, [new URL(file, dir).pathname, ...args], {
      encoding: 'utf8',
    });
    const ok = run.status === 0;
    results.push({
      label,
      ok,
      seconds: Math.round((Date.now() - started) / 1000),
      output: run.stdout + run.stderr,
    });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  (${results.at(-1).seconds}s)`);
  }
}

const failed = results.filter((result) => !result.ok);
for (const item of failed)
  console.log(`\n--- ${item.label} ---\n${item.output.split('\n').slice(-25).join('\n')}`);
console.log(`\n${results.length - failed.length}/${results.length} unit test runs passed`);
process.exit(failed.length ? 1 : 0);
