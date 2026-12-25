// Deleting a store and everything made for it.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import * as db from '../db.mjs';
import { env, root, run } from '../subscription-core.mjs';
import { databaseUrlFor, loadSettings } from '../customers.mjs';
import { removeDatabase as removeNeonDatabase } from '../../../console/server/lib/neon.mjs';
import { cleanDomain, deleteWidget, findZone } from '../../../console/server/lib/domain.mjs';
import { configFile, customerTarget, fail, noop, workerName } from './shared.mjs';
import { setupCheck } from './checks.mjs';
import { mediaKeys, plural, readStore, removeLocalFiles } from './golive.mjs';

// ---- deleting a store and everything made for it ----------------------------------------------------------------------
// What exists for a store, in plain words (shown before anything is deleted).
export function deletePlan(rec) {
  const st = loadSettings();
  const live = !!rec.remote || rec.driver === 'pg';
  const items = [];
  if (!live || rec.practiceRetired)
    items.push('The practice database and uploaded photos on this computer');
  if (rec.remote)
    items.push(
      'Its Cloudflare database (all products, orders, customers) and photo storage',
      'Its published shop (the Worker) and its address on workers.dev',
    );
  if (rec.turnstileSitekey) items.push('Its Turnstile human-verification widget');
  if (rec.domain) items.push(`Its own address ${rec.domain} (released when the shop is deleted)`);
  if (rec.driver === 'pg' && rec.neonDb && st.neonKey)
    items.push(`Its Neon database "${rec.neonDb}"`);
  if (rec.driver === 'pg' && !rec.neonDb)
    items.push(
      'Its published shop (the Worker). Your own Postgres database is not touched: remove it yourself if you no longer need it',
    );
  items.push('Its settings, keys and files in the customers folder and its wrangler settings file');
  return {
    items,
    keeps: ['Invoices and receipts you made for it stay in Billing (they are your records)'],
  };
}

const gone = (error) =>
  /not found|does not exist|10007|7003|10006|doesn't exist|no such (worker|bucket|database|key)/i.test(
    String(error.message),
  );

// Deletes the store online and on this computer. Each step can be repeated: something already gone counts as done.
// If a step fails the store stays in the list (so you can press Delete again after fixing it); opts.force forgets it anyway.
export async function deleteStore(rec, log = noop, opts = {}) {
  const st = loadSettings();
  const config = rec.config || configFile(rec.slug);
  const cfgPath = join(root, config);
  const toml = existsSync(cfgPath) ? readFileSync(cfgPath, 'utf8') : '';
  const live = !!rec.remote || rec.driver === 'pg';
  const problems = [];
  const step = async (label, failLabel, fn) => {
    const match = label.match(/^(.*?) deleted(.*)$/);
    const doing = match
      ? `Deleting ${match[1].replace(/^[A-Z](?=[a-z])/, (item) => item.toLowerCase())}${match[2]}`
      : label;
    log(`→ ${doing}…`);
    const t0 = Date.now();
    const beat = setInterval(
      () =>
        log(
          `  …still ${doing.replace(/^Deleting/, 'deleting')} (${Math.round((Date.now() - t0) / 1000)}s)`,
        ),
      8000,
    );
    try {
      try {
        await fn();
      } finally {
        clearInterval(beat);
      }
      log(`✓ ${label}`);
    } catch (error) {
      if (gone(error)) {
        log(`✓ ${label} (already gone)`);
        return;
      }
      const lines = String(error.message)
        .split('\n')
        .map((part) => part.trim())
        .filter(Boolean);
      const why = (
        lines
          .filter((line) =>
            /error|fail|denied|unauthori|permission|not authorized|forbidden|invalid|cannot|could not/i.test(
              line,
            ),
          )
          .slice(0, 2)
          .join(' ') || lines.slice(-2).join(' ')
      ).slice(0, 300);
      problems.push(`${failLabel}: ${why}`);
      log(`✗ ${failLabel}: ${why}`);
    }
  };
  if (live) {
    log('→ Checking the Cloudflare connection…');
    const cf = (await setupCheck()).find((item) => item.id === 'cloudflare');
    if (!cf?.ok)
      fail(
        'Cloudflare is not connected, so its online parts cannot be deleted. Open Setup, press "Connect Cloudflare" and try again.',
      );
  }

  // names of the uploaded files, read before the database goes
  log('→ Listing the uploaded files…');
  let keys = [];
  try {
    if (rec.driver === 'pg' && !rec.databaseUrl && !databaseUrlFor(rec, env))
      throw new Error('no url');
    keys = mediaKeys(await readStore(customerTarget(rec)));
  } catch {
    log(
      "(Could not list the store's uploaded files; photo storage is removed as a whole where possible.)",
    );
  }

  if (rec.turnstileSitekey && st.cfToken && st.domain) {
    await step(
      'Turnstile human-verification widget deleted',
      'The Turnstile widget could not be deleted',
      async () => {
        const zone = await findZone(st.cfToken, cleanDomain(st.domain));
        await deleteWidget(st.cfToken, zone.accountId, rec.turnstileSitekey);
      },
    );
  }
  if (live && existsSync(cfgPath)) {
    await step('Published shop (Worker) deleted', 'The published shop could not be deleted', () =>
      run('npx', ['wrangler', 'delete', workerName(toml, rec.slug), '--force', '-c', config], {
        log: noop,
      }),
    );
  }
  if (rec.remote) {
    if (keys.length) log(`Removing ${plural(keys.length, 'uploaded file')} from photo storage…`);
    let done = 0;
    const queue = keys.slice();
    const worker = async () => {
      for (let thirdIndex; (thirdIndex = queue.shift());) {
        try {
          await run(
            'npx',
            [
              'wrangler',
              'r2',
              'object',
              'delete',
              `${rec.slug}-media/${thirdIndex}`,
              '--remote',
              '-c',
              config,
            ],
            { log: noop },
          );
        } catch {
          /* the bucket delete below reports anything left */
        }
        done++;
        if (done % 5 === 0 || done === keys.length)
          log(`  removed ${done} of ${keys.length} files`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    await step('Photo storage deleted', 'The photo storage could not be deleted', () =>
      run('npx', ['wrangler', 'r2', 'bucket', 'delete', `${rec.slug}-media`, '-c', config], {
        log: noop,
      }),
    );
    await step('Cloudflare database deleted', 'The Cloudflare database could not be deleted', () =>
      run(
        'npx',
        [
          'wrangler',
          'd1',
          'delete',
          (toml.match(/database_name\s*=\s*"([^"]+)"/) || [])[1] || rec.slug,
          '--skip-confirmation',
          '-c',
          config,
        ],
        { log: noop },
      ),
    );
  }
  if (rec.driver === 'pg' && rec.neonDb && st.neonKey && st.neonProject) {
    await step(
      `Neon database "${rec.neonDb}" deleted`,
      'The Neon database could not be deleted',
      () => removeNeonDatabase(st.neonKey, st.neonProject, rec.slug),
    );
  }

  // the practice copy on this computer (also what is left after a store went live)
  const practiceFile = join(root, 'customers', `${rec.slug}.practice.toml`);
  const practiceSrc = existsSync(practiceFile)
    ? practiceFile
    : !live && existsSync(cfgPath)
      ? cfgPath
      : '';
  if (practiceSrc) {
    await step(
      'Practice database and photos on this computer deleted',
      'The practice data on this computer could not be deleted',
      async () => {
        removeLocalFiles(readFileSync(practiceSrc, 'utf8'));
      },
    );
  }

  if (problems.length && !opts.force) {
    fail(
      `Not everything could be deleted:\n- ${problems.join('\n- ')}\nThe store is still in the list. Fix the problem and press Delete again, or choose "Remove from this list anyway" to forget it (anything left online must then be removed in the Cloudflare dashboard).`,
    );
  }
  // files on this computer
  for (const [kind, key] of [
    ['customer', rec.slug],
    ['secret', rec.slug],
    ['env', rec.slug],
    ['status', rec.slug],
    ['file', config],
    ['file', `wrangler.${rec.slug}.live.toml`],
  ])
    db.del(kind, key);
  for (const item of [`${rec.slug}.local.env`, `${rec.slug}.practice.toml`])
    rmSync(join(root, 'customers', item), { force: true });
  for (const item of [config, `wrangler.${rec.slug}.live.toml`])
    if (item !== 'wrangler.toml') rmSync(join(root, item), { force: true });
  log('✓ Settings and files on this computer removed');
  log(
    problems.length
      ? `Removed from the list. Still to check by hand: ${problems.join('; ')}.`
      : `Done. ${rec.name} and everything made for it is gone.`,
  );
  return { slug: rec.slug, problems };
}
