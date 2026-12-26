// Building the web app and publishing a store's Worker.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as rollbacks from '../../../console/server/lib/rollback.mjs';
import { connect, env, root, run } from '../subscription-core.mjs';
import { appVersion, databaseUrlFor, loadSettings, updateCustomer } from '../customers.mjs';
import { locateBranch } from '../../../console/server/lib/neon.mjs';
import { loadEnv } from '../envvars.mjs';
import { configFile, customerTarget, fail, noop } from './shared.mjs';
import { why } from './checks.mjs';
import { audit, auditSql, migrate } from './changes.mjs';
import { readTextIfExists, writeTextAtomic } from '../files.mjs';

// ---- build + publish --------------------------------------------------------------------------------------------
export async function buildWeb(log = noop) {
  log('Preparing the latest version of the shop…');
  await run('npm', ['--prefix', 'web', 'run', 'build'], {
    log: (line) => /error|built in|warn/i.test(line) && log(line),
  });
}

async function setSecrets(rec, log) {
  const config = rec.config || configFile(rec.slug);
  await run('npx', ['wrangler', 'secret', 'put', 'JWT_SECRET', '-c', config], {
    input: randomBytes(32).toString('hex'),
    log: noop,
  });
  log('Security key created for this store (unique to it).');
  for (const [name, value] of Object.entries(loadEnv(rec.slug).secrets)) {
    await run('npx', ['wrangler', 'secret', 'put', name, '-c', config], {
      input: value,
      log: noop,
    });
    log(`Setting saved on the server: ${name}`);
  }
  if (rec.driver === 'pg') {
    await run('npx', ['wrangler', 'secret', 'put', 'DATABASE_URL', '-c', config], {
      input: databaseUrlFor(rec, env),
      log: noop,
    });
    log('Database connection saved on the server.');
  }
}

// Update = database update + latest app + publish. Safe to run any time, as often as you like.
// Photo storage is optional. If the bucket is missing, Cloudflare refuses to publish ("R2 bucket not found"), so: make it and try again;
// if it cannot be made (R2 not turned on, or the token cannot), publish without it. Pasted image links still work, and uploads
// come back by themselves the next time the bucket can be made. Switching it off comments the settings out, marked "#R2# ".
function setR2(file, on) {
  const lines = (readTextIfExists(file) ?? '').split('\n');
  let inBlock = false;
  const out = lines.map((line) => {
    const text = line.replace(/^#R2# /, '');
    if (/^\[\[r2_buckets\]\]/.test(text)) {
      inBlock = true;
      return on ? text : `#R2# ${text}`;
    }
    if (inBlock) {
      if (/^\s*$/.test(text) || /^\[/.test(text)) inBlock = false;
      else return on ? text : `#R2# ${text}`;
    }
    return line;
  });
  writeTextAtomic(file, out.join('\n'));
}

// Large-shop mode keeps search answers in Workers KV (api/storefront/lib/kvcache.js). The namespace is made once per store and its id
// written into the store's settings file as the CACHE binding. Best effort: without it the mode still works, using the database.
export async function ensureCacheKv(rec, config, log = noop) {
  const file = join(root, config);
  const toml = readTextIfExists(file);
  if (toml === null) return false;
  if (/binding\s*=\s*"CACHE"/.test(toml)) return true;
  const title = `${rec.slug}-cache`;
  try {
    log('Making the shared cache (Workers KV) for this store…');
    let out = '';
    try {
      out = await run('npx', ['wrangler', 'kv', 'namespace', 'create', title], { log: noop });
    } catch (error) {
      out = String(error.message || error);
    }
    let id = (out.match(/"?id"?\s*[=:]\s*"([0-9a-f]{32})"/i) || [])[1];
    if (!id) {
      const list = await run('npx', ['wrangler', 'kv', 'namespace', 'list'], { log: noop });
      const rows = JSON.parse(list.slice(list.indexOf('[')));
      id = rows.find((row) => row.title === title || row.title.endsWith(`-${title}`))?.id;
    }
    if (!id) throw new Error('Cloudflare did not return the cache id');
    writeTextAtomic(
      file,
      `${toml.trimEnd()}\n\n[[kv_namespaces]]\nbinding = "CACHE"\nid = "${id}"\n`,
    );
    return true;
  } catch (error) {
    log(
      `! The shared cache could not be made (${why(error)}). Large-shop mode still works, a little slower. Check that the access token has "Workers KV Storage: Edit", then save the setting again.`,
    );
    return false;
  }
}

// A store's settings file is written once, when the store is made, so one made by an older version can point at files that have since moved
// (Cloudflare then says "The entry-point file at src/index.js was not found"). Point the app file and the shop folder at where they are now.
export function repairPaths(config, log = noop) {
  const file = join(root, config);
  let toml = readFileSync(file, 'utf8');
  const current = readFileSync(join(root, 'wrangler.toml'), 'utf8');
  const before = toml;
  const fixes = [
    [/^main = "(.*)"/m, 'main'],
    [/^directory = "(.*)"/m, 'shop folder'],
  ];
  for (const [pattern, label] of fixes) {
    const mine = toml.match(pattern);
    const right = current.match(pattern);
    if (mine && right && mine[1] !== right[1] && !existsSync(join(root, mine[1]))) {
      toml = toml.replace(pattern, right[0]);
      log(`Repaired the ${label} path in ${config}: ${mine[1]} → ${right[1]}`);
    }
  }
  if (toml !== before) writeTextAtomic(file, toml);
}

export async function wranglerDeploy(config, log, filter) {
  const file = join(root, config);
  repairPaths(config, log);
  const text = () => readFileSync(file, 'utf8');
  const attempt = () => run('npx', ['wrangler', 'deploy', '-c', config], { log: filter });
  const makeBucket = async () => {
    const name = (text().match(/bucket_name = "(.*)"/) ||
      text().match(/bucket_name = "(.*)"/) ||
      [])[1];
    if (!name) return false;
    try {
      await run('npx', ['wrangler', 'r2', 'bucket', 'create', name, '-c', config], { log: noop });
      return true;
    } catch (error) {
      return /already exists|10004/i.test(String(error.message || error));
    }
  };
  if (/^#R2# /m.test(text()) && (await makeBucket())) {
    setR2(file, true);
    log('Photo storage is back on.');
  }
  try {
    return await attempt();
  } catch (error) {
    if (!/10085|R2 bucket .* not found/i.test(String(error.message || error))) throw error;
    if (await makeBucket()) {
      log('Photo storage created.');
      return attempt();
    }
    setR2(file, false);
    log(
      '! Photo upload storage (R2) could not be created, so the store was published without it. Pasted image links work; uploads are off until R2 is turned on in your Cloudflare account and you press Update again.',
    );
    return attempt();
  }
}

export async function deploy(rec, log = noop) {
  const live = rec.driver === 'pg' || rec.remote;
  const config = rec.config || configFile(rec.slug);
  // Note how the store is now, so this update can be rolled back (only the last update can).
  const before = live
    ? await rollbacks.snapshot({
        config,
        d1Name: customerTarget(rec).d1Name,
        driver: rec.driver === 'pg' ? 'pg' : 'd1',
        log,
      })
    : null;
  // A Postgres store: the Console does not back up or roll back its database. Note where the data lives and the time, so the
  // Roll back screen can say which Neon branch to restore, and to when. A problem here never stops the update.
  const startedAt = new Date().toISOString();
  let where = null;
  if (live && rec.driver === 'pg') {
    const st = loadSettings();
    where = {
      database: rec.neonDb || '',
      project: rec.neonDb ? st.neonProject || '' : '',
      at: startedAt,
    };
    if (rec.neonDb && st.neonKey && rec.neonProjectId) {
      try {
        Object.assign(where, await locateBranch(st.neonKey, rec.neonProjectId));
      } catch {
        /* the project and database are still noted */
      }
    }
    log(
      rec.neonDb
        ? `! This store's data is in Neon (project "${where.project}"${where.branchName ? `, branch "${where.branchName}"` : ''}, database "${where.database}"). The Console does not back it up or roll it back. To be able to go back, note the time ${startedAt} (UTC): you can restore from Neon to just before it.`
        : "! This store's data is in your own Postgres. The Console does not back it up or roll it back: make a backup before updating.",
    );
  }
  const ran = await migrate(rec, log);
  await buildWeb(log);
  if (!live) {
    log(
      `Practice store: nothing is published online. Start it on this computer with:  npx wrangler dev -c ${
        rec.config || configFile(rec.slug)
      }`,
    );
    updateCustomer(rec.slug, { deployedAt: new Date().toISOString(), version: appVersion() });
    return { url: '', published: false };
  }
  log('Publishing to Cloudflare…');
  const out = await wranglerDeploy(
    rec.config || configFile(rec.slug),
    log,
    (line) => /https?:\/\/|uploaded|deployed|version/i.test(line) && log(line),
  );
  const url = rec.domain
    ? `https://${rec.domain}`
    : (out.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0] || rec.url || '';
  let { secretsSet } = rec;
  if (!secretsSet) {
    try {
      await setSecrets(rec, log);
      secretsSet = true;
    } catch (error) {
      log(
        `! Could not set the security key yet: ${String(error.message).split('\n')[0]}. Press Update again.`,
      );
    }
  }
  updateCustomer(rec.slug, {
    url,
    deployedAt: new Date().toISOString(),
    version: appVersion(),
    secretsSet,
    rollback: before?.workerVersionId
      ? {
          ...before,
          ...(where ? { where } : {}),
          fromVersion: rec.version || '',
          fromDeployedAt: rec.deployedAt || '',
          toVersion: appVersion(),
          migrations: ran || [],
        }
      : null,
  });
  await audit(
    rec,
    'DEPLOY',
    'version',
    `Shop updated${rec.version ? ` from ${rec.version}` : ''} to ${appVersion()}`,
    { from: rec.version || '', to: appVersion() },
  );
  if (!before?.workerVersionId)
    log('(This update cannot be rolled back: the version running before it could not be noted.)');
  log(`Published${url ? `: ${url}` : '.'}`);
  return { url, published: true };
}

// Rolls the store back to how it was before its last update. `database: true` also restores the database to that moment
// (Cloudflare D1 only), which loses everything written since: orders, customers, renewals.
export async function rollback(rec, { database = false } = {}, log = noop) {
  const live = rec.driver === 'pg' || rec.remote;
  if (!live) fail('Only a store that is published online can be rolled back.');
  const currentRollback = rec.rollback;
  const config = rec.config || configFile(rec.slug);
  const res = await rollbacks.rollBack({ r: currentRollback, config, database: !!database, log });
  if (!res.restoredDatabase) {
    // The history lives in the database, so it is only written when the database was not restored.
    try {
      const db = await connect(customerTarget(rec));
      try {
        await db.exec(
          auditSql(
            'ROLLBACK',
            'version',
            `Shop rolled back to ${currentRollback.fromVersion || 'the previous version'}`,
            {
              from: currentRollback.toVersion,
            },
          ),
        );
      } finally {
        await db.close();
      }
    } catch {
      /* the history is a nicety */
    }
  }
  updateCustomer(rec.slug, {
    version: currentRollback.fromVersion || '',
    deployedAt: currentRollback.fromDeployedAt || rec.deployedAt,
    rollback: null, // only the last update can be rolled back
    lastRollback: {
      at: new Date().toISOString(),
      to: currentRollback.fromVersion || '',
      database: res.restoredDatabase,
      undoBookmark: res.undoBookmark,
    },
  });
  log(
    `Rolled back${currentRollback.fromVersion ? ` to version ${currentRollback.fromVersion}` : ''}.`,
  );
  return { ...res, version: currentRollback.fromVersion || '' };
}
