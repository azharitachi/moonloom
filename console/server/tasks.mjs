// Tasks that run in the background with a live log (one at a time per store), the activity record, and the cached status of each store.
import { randomBytes } from 'node:crypto';
import { actorStore, actorName } from './lib/actor.mjs';
import { appVersion, listCustomers } from '../../scripts/lib/customers.mjs';
import * as ops from '../../scripts/lib/ops/index.mjs';
import { isLargeShop, LARGE_SHOP_AT, LARGE_SHOP_VARIANTS_AT } from '../../scripts/lib/envvars.mjs';
import { describeRollback } from './lib/rollback.mjs';
import * as local from './lib/local.mjs';
import { UserError } from '../../scripts/lib/subscription-core.mjs';
import * as state from '../../scripts/lib/cloudstate.mjs';
import * as db from '../../scripts/lib/db.mjs';
import * as audit from './lib/audit.mjs';
import { JobLocks, LockError, WHOLE } from './lib/joblocks.mjs';
import { Busy } from './errors.mjs';
import { CLOUD } from './config.mjs';

// The audit trail: every change anyone makes (and every refused try), who, what, when and from where. Newest 3000 are kept.
export function recordAudit(actor, method, path, body, result, err) {
  try {
    if (!audit.worthRecording(method, path)) return;
    const nameOf = (slug) => listCustomers().find((item) => item.slug === slug)?.name || slug;
    const entry = audit.entry({ actor, method, path, body, result, error: err?.message, nameOf });
    db.put('audit', entry.id, entry);
    const rows = db
      .all('audit')
      .map((item) => item.key)
      .sort();
    for (const row of rows.slice(0, Math.max(0, rows.length - audit.KEEP))) db.del('audit', row);
  } catch (error) {
    console.error(`[console] could not write the audit trail: ${error.message}`);
  }
}

export const jobs = new Map();

export const locks = new JobLocks();

// The history of tasks: who ran what, when, and how it went. Kept in the Console database (newest 500), with the end of each log.
const KEEP_TASKS = 500;

function saveActivity(job) {
  try {
    const running = job.status === 'running';
    db.put('activity', job.id, {
      id: job.id,
      title: job.title,
      store: job.store,
      who: job.who,
      by: job.by,
      role: job.role,
      status: job.status,
      startedAt: new Date(job.startedAt).toISOString(),
      finishedAt: running ? '' : new Date().toISOString(),
      error: job.error,
      log: running ? '' : job.lines.join('\n').slice(-8000),
    });
    if (!running) {
      const old = db
        .all('activity')
        .map((item) => item.value)
        .sort((left, right) => String(right.startedAt).localeCompare(String(left.startedAt)))
        .slice(KEEP_TASKS);
      for (const item of old) db.del('activity', item.id);
    }
  } catch {
    /* the history is a nicety: never stop a task for it */
  }
}

export function launch(title, fn, key = WHOLE) {
  const job = {
    id: randomBytes(5).toString('hex'),
    title,
    key,
    who: '',
    lines: [],
    status: 'running',
    result: null,
    error: '',
    startedAt: Date.now(),
  };
  const store = actorStore.getStore();
  job.who = actorName(store);
  job.by = store?.email || '';
  job.role = store?.role || '';
  job.store = key === WHOLE ? '' : String(key).replace(/^new:/, '');
  try {
    locks.acquire(job.id, title, key);
  } catch (error) {
    if (error instanceof LockError) throw new Busy(error.message);
    throw error;
  }
  jobs.set(job.id, job);
  saveActivity(job);
  const log = (line) => job.lines.push(String(line));
  Promise.resolve()
    .then(() => fn(log))
    .then((result) => {
      job.result = result ?? null;
      job.status = 'done';
    })
    .catch((error) => {
      job.error =
        error instanceof UserError || error.message
          ? String(error.message)
          : 'Something went wrong.';
      job.status = 'failed';
      if (!(error instanceof UserError)) job.lines.push(error.stack || String(error));
    })
    .finally(() => {
      locks.release(job.id);
      db.recordJob(job);
      saveActivity(job);
      if (CLOUD) state.push().catch(() => {});
    });
  return job.id;
}

export const startJob = (title, fn) => launch(title, fn, WHOLE);

// ---- status cache (asking a live database takes a few seconds) -------------------------------------------------------
export const cache = new Map();

// a change was made: drop what we knew (here and in the database), so the next look asks the store itself
export const forget = (slug) => {
  cache.delete(slug);
  db.del('status', slug);
};

export async function statusOf(rec, fresh) {
  // after a restart, show the last known status at once (kept in the database) and refresh it quietly
  if (!cache.has(rec.slug) && !fresh) {
    const old = db.get('status', rec.slug);
    if (old) cache.set(rec.slug, { at: 0, value: old });
  }
  const hit = cache.get(rec.slug);
  if (!fresh && hit) {
    if (Date.now() - hit.at > 60000) refreshStatus(rec);
    return hit.value;
  } // show what we know at once, refresh quietly
  return refreshStatus(rec);
}

const refreshing = new Map();

function refreshStatus(rec) {
  if (refreshing.has(rec.slug)) return refreshing.get(rec.slug);
  const currentFinally = (async () => {
    let value;
    try {
      value = { ok: true, ...(await ops.status(rec)) };
    } catch (error) {
      value = { ok: false, error: String(error.message).split('\n')[0] };
    }
    cache.set(rec.slug, { at: Date.now(), value });
    if (value.ok) db.put('status', rec.slug, value);
    return value;
  })().finally(() => refreshing.delete(rec.slug));
  refreshing.set(rec.slug, currentFinally);
  return currentFinally;
}

export const publicRec = (rec) => ({
  slug: rec.slug,
  name: rec.name,
  adminEmail: rec.adminEmail,
  url: rec.url || '',
  live: !!(rec.remote || rec.driver === 'pg'),
  local: local.listLocal().find((item) => item.slug === rec.slug)?.url || '',
  canRun: local.canRunHere(rec),
  driver: rec.driver,
  preset: rec.preset,
  deployedAt: rec.deployedAt || '',
  version: rec.version || '',
  needsUpdate: (!!rec.version && rec.version !== appVersion()) || !rec.version,
  onboardedAt: rec.onboardedAt,
  domain: rec.domain || '',
  ownDomain: rec.ownDomain || null,
  practiceRetired: !!rec.practiceRetired,
  turnstile: !!rec.turnstileSitekey,
  imageHost: rec.imageHost || '',
  largeShop: isLargeShop(rec.slug),
  largeShopAt: LARGE_SHOP_AT,
  largeShopVariantsAt: LARGE_SHOP_VARIANTS_AT,
  rollback: describeRollback(rec.rollback),
  lastRollback: rec.lastRollback || null,
});
