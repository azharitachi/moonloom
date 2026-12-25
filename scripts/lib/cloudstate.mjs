// The online console runs in a container whose disk is wiped whenever it sleeps. What matters is kept in the console's own
// D1 database (scripts/lib/db.mjs): the list of stores, settings, keys, invoices, and each store's Cloudflare config file.
// The container reaches D1 through the gate Worker at http://db.worker; it never holds a key for it.
// Config files (wrangler.<slug>.toml) are needed on disk for deploys, so they are written back from the database at start and
// saved to it again whenever they change. No state files are uploaded anywhere.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as db from './db.mjs';
import { root } from './subscription-core.mjs';

// Where the previous version of the console kept its state (one archive in R2). Read once to move it into the database.
const LEGACY_STATE_URL = process.env.STATE_URL || 'http://state.worker/state';
const tomls = () => readdirSync(root).filter((item) => /^wrangler\..+\.toml$/.test(item));

async function importOldArchive(log) {
  try {
    const res = await fetch(LEGACY_STATE_URL);
    if (!res.ok) return;
    const dir = mkdtempSync(join(tmpdir(), 'mlold-'));
    writeFileSync(join(dir, 'state.tgz'), Buffer.from(await res.arrayBuffer()));
    if (spawnSync('tar', ['-xzf', join(dir, 'state.tgz'), '-C', dir]).status !== 0) return;
    const importLegacy = db.importLegacy(join(dir, 'customers'), { move: false, rootDir: dir });
    log(`[db] moved ${importLegacy} records from the old saved state into the database.`);
    await db.flush();
  } catch (error) {
    log(`[db] the old saved state could not be read: ${error.message}`);
  }
}

export async function restore(log = console.log) {
  try {
    await db.init(log);
  } catch (error) {
    log(`[db] ${error.message}`);
    throw error;
  }
  if (db.isEmpty()) await importOldArchive(log);
  for (const { key, value } of db.all('file')) writeFileSync(join(root, key), value);
  log('[db] ready.');
  return true;
}

const seen = new Map(); // file name -> last text saved
export function markSaved() {
  for (const item of tomls()) seen.set(item, readFileSync(join(root, item), 'utf8'));
  for (const { key, value } of db.all('file')) seen.set(key, value);
}
// Save changed config files, remove deleted ones, then make sure every queued write reached the database.
export async function push(log = console.log) {
  const now = new Set(tomls());
  for (const item of now) {
    const text = readFileSync(join(root, item), 'utf8');
    if (seen.get(item) !== text) {
      db.put('file', item, text);
      seen.set(item, text);
    }
  }
  for (const { key } of db.all('file'))
    if (!now.has(key) && existsSync(root)) {
      db.del('file', key);
      seen.delete(key);
    }
  try {
    await db.flush();
  } catch (error) {
    log(`[db] ${error.message}`);
    return false;
  }
  return true;
}

// Save a moment after changes stop, and again every 30 seconds as a safety net.
let timer = null;
export function saveSoon(log = console.log) {
  clearTimeout(timer);
  timer = setTimeout(() => push(log).catch((error) => log(`[db] ${error.message}`)), 800);
}
export function keepSaving(log = console.log) {
  setInterval(() => push(log).catch(() => {}), 30000).unref();
}
