// Safe ways to read and replace a settings file.
//
// "Is the file there? then read or write it" can go wrong: the file can appear or vanish between the two steps. So nothing
// here checks first. A read just tries and reports "missing" as null, and a write goes to a new temporary file next to the
// target that is then renamed over it. A rename is a single step, so a reader sees the old file or the new one, never half of
// one, and two writers cannot leave a mixed file behind.
import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

// The text of the file, or null when it does not exist. Any other problem (no permission, a folder) is still an error.
export function readTextIfExists(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// Replaces the file with this text in one step. The temporary file is created new ('wx'), so it can never be someone else's.
export function writeTextAtomic(path, text) {
  const temporary = join(dirname(path), `.${basename(path)}.${randomBytes(6).toString('hex')}.tmp`);
  try {
    writeFileSync(temporary, text, { flag: 'wx' });
    renameSync(temporary, path);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // nothing was written, so nothing to remove
    }
    throw error;
  }
}
