// Records the fingerprint of every migration file in db/migrations/checksums.json, and refuses to
// continue if a file that was recorded earlier has been edited since.
//
//   node scripts/lock-migrations.mjs        after `node scripts/new-migration.mjs`, once the new file is written
//   node scripts/lock-migrations.mjs --check   only check (used by node tests/unit/migrations.test.mjs)
//
// A migration that has been released must never change, because databases that already ran it will not run it again.
import { join } from 'node:path';
import { readTextIfExists, writeTextAtomic } from './lib/files.mjs';
import { helpIfAsked } from './lib/help.mjs';
import { MIGRATIONS_DIR, load } from './lib/migrations.mjs';

helpIfAsked(import.meta.url);

const lockPath = join(MIGRATIONS_DIR, 'checksums.json');
const lockText = readTextIfExists(lockPath);
const locked = lockText === null ? {} : JSON.parse(lockText);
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
      `EDITED after it was locked: ${item}. Put the change in a new migration instead (node scripts/new-migration.mjs <name>).`,
    );
  for (const item of missing) console.error(`DELETED after it was locked: ${item}.`);
  process.exit(1);
}
if (check) {
  if (fresh.length) {
    console.error(`Not locked yet: ${fresh.join(', ')}. Run: node scripts/lock-migrations.mjs`);
    process.exit(1);
  }
  console.log(`All ${files.length} migration files match the lock.`);
} else {
  for (const file of files) locked[file.name] = file.checksum;
  writeTextAtomic(lockPath, `${JSON.stringify(locked, null, 2)}\n`);
  console.log(fresh.length ? `Locked: ${fresh.join(', ')}` : 'Nothing new to lock.');
}
