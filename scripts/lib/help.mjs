// `node scripts/<name>.mjs --help` prints the comment block at the top of that script (its usage guide).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function helpIfAsked(metaUrl, argv = process.argv.slice(2)) {
  if (!argv.includes('--help') && !argv.includes('-h')) return;
  const lines = readFileSync(fileURLToPath(metaUrl), 'utf8').split('\n');
  const out = [];
  for (const line of lines) {
    if (!line.startsWith('//')) {
      if (out.length) break;
      else continue;
    }
    out.push(line.replace(/^\/\/ ?/, ''));
  }
  console.log(`\n${out.join('\n')}\n`);
  process.exit(0);
}
