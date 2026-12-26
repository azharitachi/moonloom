// Environment variables (settings) per store.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { UserError, root, run } from '../subscription-core.mjs';
import {
  CATALOG,
  MANAGED,
  check,
  checkName,
  loadEnv,
  saveEnv,
  withVarsBlock,
  writeLocalEnvFile,
} from '../envvars.mjs';
import { configFile, fail, noop } from './shared.mjs';
import { buildWeb, ensureCacheKv, wranglerDeploy } from './publish.mjs';
import { readTextIfExists, writeTextAtomic } from '../files.mjs';
import { nudgeIndex } from './largeshop.mjs';

// ---- settings (environment variables) per store -----------------------------------------------------------------
export function envView(rec) {
  const { vars, secrets } = loadEnv(rec.slug);
  const known = new Set(CATALOG.map((item) => item.name));
  return {
    items: CATALOG.map((item) => ({
      name: item.name,
      label: item.label,
      help: item.help,
      group: item.group,
      secret: !!item.secret,
      options: item.options || null,
      example: item.example || '',
      fallback: item.fallback || '',
      kind: item.kind || '',
      value: item.secret ? '' : (vars[item.name] ?? ''),
      isSet: item.secret ? !!secrets[item.name] : vars[item.name] !== undefined,
    })),
    custom: [
      ...Object.entries(vars)
        .filter(([key]) => !known.has(key))
        .map(([name, value]) => ({ name, secret: false, value })),
      ...Object.keys(secrets)
        .filter((key) => !known.has(key))
        .map((name) => ({ name, secret: true, value: '' })),
    ].sort((left, right) => left.name.localeCompare(right.name)),
    managed: MANAGED.filter((item) => item.name !== 'DATABASE_URL' || rec.driver === 'pg'),
    live: !!(rec.remote || rec.driver === 'pg'),
    published: !!(rec.url || rec.deployedAt),
  };
}

// changes: [{ name, value (string, or null to remove), secret }]. Saves, then makes the store use them:
// live stores get secrets on Cloudflare and are published again when a plain setting changed; practice stores read them on start.
export async function changeEnv(rec, changes, log = noop) {
  if (!Array.isArray(changes) || !changes.length) fail('Nothing to change.');
  const cur = loadEnv(rec.slug);
  const next = { vars: { ...cur.vars }, secrets: { ...cur.secrets } };
  const touched = { secrets: [], removedSecrets: [], vars: false };
  for (const change of changes) {
    const catalog = CATALOG.find((item) => item.name === change.name);
    const secret = catalog ? !!catalog.secret : !!change.secret;
    try {
      if (change.value === null || (change.value === '' && !secret)) {
        // remove; an empty plain value means "use the default"
        checkName(change.name);
        if (secret) {
          delete next.secrets[change.name];
          touched.removedSecrets.push(change.name);
        } else {
          delete next.vars[change.name];
          touched.vars = true;
        }
      } else {
        const currentCheck = check(change.name, change.value, secret);
        if (!currentCheck) fail(`${change.name}: type a value, or remove the setting.`);
        if (secret) {
          next.secrets[change.name] = currentCheck;
          delete next.vars[change.name];
          touched.secrets.push(change.name);
        } else {
          next.vars[change.name] = currentCheck;
          delete next.secrets[change.name];
          touched.vars = true;
        }
      }
    } catch (error) {
      throw error instanceof UserError ? error : new UserError(error.message);
    }
  }
  saveEnv(rec.slug, next);
  const config = join(root, rec.config || configFile(rec.slug));
  const configText = readTextIfExists(config);
  if (configText !== null) writeTextAtomic(config, withVarsBlock(configText, next.vars));
  writeLocalEnvFile(rec.slug);
  log('Saved.');
  const live = !!(rec.remote || rec.driver === 'pg');
  if (live && String(next.vars.CATALOG_MODE || '').toLowerCase() === 'indexed' && rec.remote)
    await ensureCacheKv(rec, rec.config || configFile(rec.slug), log);
  if (!live) {
    log('Practice store: it uses these the next time it starts.');
    return { applied: 'local' };
  }
  if (!rec.url && !rec.deployedAt) {
    log('This store is not published yet. These settings are applied when you publish it.');
    return { applied: 'later' };
  }
  const cfg = rec.config || configFile(rec.slug);
  try {
    for (const name of touched.secrets) {
      await run('npx', ['wrangler', 'secret', 'put', name, '-c', cfg], {
        input: next.secrets[name],
        log: noop,
      });
      log(`Sent to Cloudflare: ${name}`);
    }
    for (const name of touched.removedSecrets) {
      await run('npx', ['wrangler', 'secret', 'delete', name, '-c', cfg], {
        input: 'y\n',
        log: noop,
      });
      log(`Removed from Cloudflare: ${name}`);
    }
    if (touched.vars) {
      if (!existsSync(join(root, 'web/dist/index.html'))) await buildWeb(log);
      log('Publishing so the new settings take effect…');
      await wranglerDeploy(cfg, log, (line) => /deployed|version/i.test(line) && log(line));
    }
  } catch (error) {
    fail(
      `Saved here, but Cloudflare did not accept it yet: ${String(error.message).split('\n').slice(-2).join(' ')}\nPress Save again once Cloudflare is connected.`,
    );
  }
  log('Live now.');
  if (touched.vars && String(next.vars.CATALOG_MODE || '').toLowerCase() === 'indexed') {
    log('Asking the shop to start building its product index…');
    await nudgeIndex(rec);
  }
  return { applied: 'live' };
}
