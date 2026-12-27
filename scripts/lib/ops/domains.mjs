// A store's own web address and the human-verification widget (Turnstile).
import { join } from 'node:path';
import { root } from '../subscription-core.mjs';
import { loadSettings, updateCustomer } from '../customers.mjs';
import {
  checkAccess,
  cleanDomain,
  ensureWidget,
  findZone,
  hostFor,
  withRoute,
} from '../../../console/server/lib/domain.mjs';
import { loadEnv } from '../envvars.mjs';
import { configFile, fail, noop } from './shared.mjs';
import { changeEnv } from './settings.mjs';
import { deploy } from './publish.mjs';
import { readTextIfExists, writeTextAtomic } from '../files.mjs';

// ---- own web address + human verification (Turnstile) ----------------------------------------------------------------
// Needs: a live store, the domain + Cloudflare access token saved in Setup (the console's settings).
export async function checkDomainSettings(domain, token) {
  const access = await checkAccess(token, cleanDomain(domain));
  return { ok: true, zone: access.status };
}

export async function setupAddress(rec, log = noop, opts = {}) {
  if (!(rec.remote || rec.driver === 'pg'))
    fail(`${rec.name} is a practice store. Make it live first, then give it its own address.`);
  const st = loadSettings();
  const domain = cleanDomain(st.domain);
  const token = st.cfToken || '';
  if (!domain || !token) fail('Save your domain and Cloudflare access token in Setup first.');
  const host = hostFor(rec.slug, domain, opts.sub);
  if (host.split('.')[0].length < 2) fail('The address name is too short.');
  log(`Checking ${domain} in your Cloudflare account…`);
  const zone = await findZone(token, domain);
  if (!zone.accountId) fail('Could not tell which Cloudflare account owns the domain.');

  const workers = (rec.url || '').match(/^https:\/\/([^/]+\.workers\.dev)/)?.[1];
  const hosts = [host, ...(workers ? [workers] : [])]; // the old address keeps working, and keeps passing the check
  log(
    rec.turnstileSitekey
      ? "Updating the store's human-verification widget…"
      : "Creating the store's human-verification widget (Turnstile)…",
  );
  const widget = await ensureWidget(token, zone.accountId, {
    name: `${rec.name} (Moonloom)`,
    hosts,
    sitekey: rec.turnstileSitekey,
  });
  updateCustomer(rec.slug, { turnstileSitekey: widget.sitekey }); // kept at once, so trying again reuses the widget

  const cfg = join(root, rec.config || configFile(rec.slug));
  const cfgText = readTextIfExists(cfg);
  if (cfgText === null) fail(`The settings file ${rec.config || configFile(rec.slug)} is missing.`);
  writeTextAtomic(cfg, withRoute(cfgText, host));
  log(`${host} will be attached to the shop when it is published.`);

  const changes = [{ name: 'PUBLIC_URL', value: `https://${host}`, secret: false }];
  if (widget.secret)
    changes.push(
      { name: 'TURNSTILE_SITE_KEY', value: widget.sitekey, secret: false },
      { name: 'TURNSTILE_SECRET', value: widget.secret, secret: true },
    );
  else if (loadEnv(rec.slug).vars.TURNSTILE_SITE_KEY !== widget.sitekey)
    log(
      '! The widget already existed and Cloudflare did not return its secret. Paste the secret in the Environment tab if it is not set there yet.',
    );
  const fresh = { ...rec, turnstileSitekey: widget.sitekey };
  const currentChangeEnv = await changeEnv(fresh, changes, log); // saves, sends the secret, and publishes (which also attaches the domain)
  if (currentChangeEnv.applied === 'later') await deploy(fresh, log);
  updateCustomer(rec.slug, {
    url: `https://${host}`,
    domain: host,
    turnstileSitekey: widget.sitekey,
  });

  log('Waiting for the new address to come online (a minute or two the first time)…');
  let up = false;
  for (let index = 0; index < (opts.tries ?? 18) && !up; index++) {
    try {
      const res = await fetch(`https://${host}/api/app-token`, {
        signal: AbortSignal.timeout(6000),
      });
      up = res.status < 500;
    } catch {
      /* not ready yet */
    }
    if (!up && index < (opts.tries ?? 18) - 1) await new Promise((r2) => setTimeout(r2, 5000));
  }
  log(
    up
      ? `Live at https://${host} with human verification on.`
      : `Saved and published. https://${host} can take a few more minutes to start working (certificate being issued). Open it later to check.`,
  );
  return { url: `https://${host}`, host, live: up };
}
