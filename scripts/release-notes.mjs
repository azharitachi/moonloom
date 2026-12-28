// Writes the release notes for one version: the matching "## <version>" section of CHANGELOG.md.
// Used by the deploy workflow to fill in the GitHub release. Prints nothing and exits 1 when the version has no section.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function sectionFor(changelog, version) {
  const lines = String(changelog).split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `## ${version}`);
  if (start < 0) return '';
  let end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  if (end < 0) end = lines.length;
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  const version =
    process.argv[2] || JSON.parse(readFileSync(new URL('package.json', root), 'utf8')).version;
  const notes = sectionFor(readFileSync(new URL('CHANGELOG.md', root), 'utf8'), version);
  if (!notes) {
    console.error(`CHANGELOG.md has no entry for ${version}.`);
    process.exit(1);
  }
  console.log(notes);
}
