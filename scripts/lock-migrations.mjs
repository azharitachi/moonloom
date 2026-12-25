// Records the fingerprint of every migration file in db/migrations/checksums.json, and refuses to
// continue if a file that was recorded earlier has been edited since.
//
//   npm run db:lock        after `npm run db:new`, once the new file is written
//   npm run db:lock -- --check   only check (used by npm run test:migrations)
//
// A migration that has been released must never change, because databases that already ran it will not run it again.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { helpIfAsked } from './lib/help.mjs';
import { MIGRATIONS_DIR, load } from './lib/migrations.mjs';

helpIfAsked(import.meta.url);

const lockPath = join(MIGRATIONS_DIR, 'checksums.json');
const locked = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : {};
const files = load();
const edited = files
  .filter((file) => locked[file.name] && locked[file.name] !== file.checksum)
  .map((file) => file.name);
const missing = Object.keys(locked).filter((key) => !files.some((file) => file.name === key));
const fresh = files.filter((file) => !locked[file.name]).map((file) => file.name);
const check = process.argv.includes('--check');

if (edited.length || missing.length) {
  for (const item of edited)
    console.error(
      `EDITED after it was locked: ${item}. Put the change in a new migration instead (npm run db:new -- <name>).`,
    );
  for (const item of missing) console.error(`DELETED after it was locked: ${item}.`);
  process.exit(1);
}
if (check) {
  if (fresh.length) {
    console.error(`Not locked yet: ${fresh.join(', ')}. Run: npm run db:lock`);
    process.exit(1);
  }
  console.log(`All ${files.length} migration files match the lock.`);
} else {
  for (const file of files) locked[file.name] = file.checksum;
  writeFileSync(lockPath, `${JSON.stringify(locked, null, 2)}\n`);
  console.log(fresh.length ? `Locked: ${fresh.join(', ')}` : 'Nothing new to lock.');
}
