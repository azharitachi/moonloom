// A customer's own domain (shop.theirbrand.com) on their store: set up the name in Cloudflare, tell the customer which DNS
// record to add, check until it works, then switch the store to it and email the customer.
import { existsSync, readFileSync } from 'node:fs';
import { resolveCname } from 'node:dns/promises';
import { join } from 'node:path';
import { root } from '../subscription-core.mjs';
import { listCustomers, loadSettings, updateCustomer } from '../customers.mjs';
import {
  addCustomHostname,
  checkAccess,
  cleanDomain,
  edgeHost,
  ensureEdge,
  ensureRoute,
  ensureWidget,
  findZone,
  baseDomain,
  looksLikeRoot,
  readCustomHostname,
  removeCustomHostname,
  removeRoute,
  validDomain,
} from '../../../console/server/lib/domain.mjs';
import { billingSettings, emailReady, sendMail } from '../../../console/server/lib/invoices.mjs';
import { configFile, fail, noop, workerName } from './shared.mjs';
import { changeEnv } from './settings.mjs';
import { deploy } from './publish.mjs';

export const GIVE_UP_AFTER = 7 * 86400000; // the background check stops asking Cloudflare after a week; the Check button still works

const saved = () => {
  const st = loadSettings();
  const domain = cleanDomain(st.domain);
  if (!domain || !st.cfToken) fail('Save your domain and Cloudflare access token in Setup first.');
  return { domain, token: st.cfToken };
};
const own = (rec) => rec.ownDomain || null;

// What the customer has to do, in words they can follow. Used by the Console panel and by the email.
export function instructions(rec) {
  const state = own(rec);
  if (!state) return null;
  const { domain } = saved();
  const target = edgeHost(domain);
  const name = state.host.slice(0, state.host.length - baseDomain(state.host).length - 1) || '@';
  return {
    host: state.host,
    target,
    steps: [
      `Sign in where ${baseDomain(state.host)} is managed (your domain company's website), and open its DNS settings.`,
      `Add a record of type CNAME. Name: ${name}. Value (target): ${target}. If there is a proxy or "orange cloud" choice, leave it as it is.`,
      'Save it. Changes usually show within minutes but can take a few hours.',
      'The store goes live on its own once the record is found; a free security certificate is made at the same time.',
    ],
    rootNote: looksLikeRoot(state.host)
      ? `${state.host} is a main domain without a prefix. Most DNS providers do not allow a CNAME there. Use www.${state.host} instead, or ask the provider for "CNAME flattening" / an "ALIAS" record.`
      : '',
  };
}

export async function requestOwnDomain(rec, rawHost, log = noop) {
  if (!(rec.remote || rec.driver === 'pg'))
    fail(`${rec.name} is a practice store. Make it live first, then add the customer's domain.`);
  const { domain, token } = saved();
  const host = cleanDomain(rawHost);
  if (!validDomain(host))
    fail('The domain does not look right. Use something like shop.theirbrand.com');
  if (host === domain || host.endsWith(`.${domain}`))
    fail(
      `${host} is under your own domain. Use "Own address" for that. This is for domains the customer owns.`,
    );
  const taken = listCustomers().find((item) => item.slug !== rec.slug && own(item)?.host === host);
  if (taken) fail(`${host} is already used by ${taken.name}.`);
  if (own(rec) && own(rec).host !== host)
    fail(`This store already has ${own(rec).host}. Remove it first to use a different domain.`);
  log(`Checking ${domain} in your Cloudflare account…`);
  const zone = await checkAccess(token, domain);
  log('Making sure custom names can be added (Cloudflare for SaaS)…');
  await ensureEdge(token, { zoneId: zone.zoneId, domain });
  log(`Adding ${host} with a free certificate…`);
  const hostname = await addCustomHostname(token, zone.zoneId, host);
  const config = rec.config || configFile(rec.slug);
  const toml = existsSync(join(root, config)) ? readFileSync(join(root, config), 'utf8') : '';
  log('Sending the name to this store…');
  const routeId = await ensureRoute(token, zone.zoneId, host, workerName(toml, rec.slug));
  updateCustomer(rec.slug, {
    ownDomain: {
      host,
      zoneId: zone.zoneId,
      hostnameId: hostname.id,
      routeId,
      requestedAt: Date.now(),
      status: 'pending',
      problems: [],
      dns: null,
      checkedAt: 0,
      platformUrl: own(rec)?.platformUrl || rec.url || '',
    },
  });
  log(`Added. Now ${host} needs one DNS record from the customer.`);
  return { host };
}

// Is the CNAME there? true / false, or null when it cannot be told (for example the customer's DNS hides it behind a proxy).
async function dnsSeen(host, target) {
  try {
    return (await resolveCname(host)).some((item) => item.replace(/\.$/, '') === target);
  } catch (error) {
    return error.code === 'ENODATA' || error.code === 'ENOTFOUND' ? false : null;
  }
}

// Asks Cloudflare how it is going and keeps what it said. Makes no change to the store itself.
export async function readOwnDomain(rec, log = noop) {
  const state = own(rec);
  if (!state) fail('This store has no own domain yet.');
  const { domain, token } = saved();
  const config = rec.config || configFile(rec.slug);
  const toml = existsSync(join(root, config)) ? readFileSync(join(root, config), 'utf8') : '';
  await ensureRoute(token, state.zoneId, state.host, workerName(toml, rec.slug)); // also repairs the route if a publish removed it
  const now = await readCustomHostname(token, state.zoneId, state.hostnameId);
  const working = now.status === 'active' && now.ssl === 'active';
  const next = {
    ...state,
    checkedAt: Date.now(),
    dns: await dnsSeen(state.host, edgeHost(domain)),
    problems: working ? [] : now.problems.slice(0, 3),
    cloudflare: { name: now.status, certificate: now.ssl },
  };
  updateCustomer(rec.slug, { ownDomain: next });
  if (!working)
    log(
      next.dns === false
        ? `Cloudflare does not see ${state.host} pointing at ${edgeHost(domain)} yet.`
        : 'Not ready yet: the name or its certificate is still being checked.',
    );
  return { working, justLive: working && state.status !== 'live', state: next };
}

// Once the name works: switches the store to it (links, emails and the human check) and emails the customer once.
export async function activateOwnDomain(rec, log = noop) {
  const { token } = saved();
  const state = own(rec);
  log(`${state.host} works. Switching the store to it…`);
  await switchStore(rec, token, log);
  const emailed = await tellCustomer(rec, state.host, log);
  updateCustomer(rec.slug, {
    url: `https://${state.host}`,
    ownDomain: { ...state, status: 'live', liveAt: Date.now(), emailed },
  });
}

export async function checkOwnDomain(rec, log = noop) {
  const result = await readOwnDomain(rec, log);
  if (result.justLive) await activateOwnDomain({ ...rec, ownDomain: result.state }, log);
  return { live: result.working };
}

// The store's links, emails and human check use the new name; the old address keeps working.
async function switchStore(rec, token, log) {
  const state = own(rec);
  if (rec.turnstileSitekey) {
    const zone = await findZone(token, cleanDomain(loadSettings().domain));
    await ensureWidget(token, zone.accountId, {
      name: `${rec.name} (Moonloom)`,
      hosts: [state.host],
      sitekey: rec.turnstileSitekey,
    });
  }
  const result = await changeEnv(
    rec,
    [{ name: 'PUBLIC_URL', value: `https://${state.host}`, secret: false }],
    log,
  );
  if (result.applied === 'later') await deploy(rec, log);
}

// One email when the domain starts working. Returns true when it was sent.
async function tellCustomer(rec, host, log) {
  if (!emailReady(billingSettings()) || !rec.adminEmail) {
    log(
      'The customer was not emailed (save your Resend key and business email in Setup → Billing and emails).',
    );
    return false;
  }
  const url = `https://${host}`;
  try {
    await sendMail({
      to: rec.adminEmail,
      subject: `${rec.name} is now available at ${host}`,
      text: `Good news: your store ${rec.name} is now available at ${url}\n\nYour old address keeps working too. Customers who visit the old one are not sent away, so use the new one in your ads, social pages and on your cards.\n\nThe store's emails and links now use ${host}.`,
      html: `<p>Good news: your store <b>${rec.name}</b> is now available at <a href="${url}">${url}</a>.</p><p>Your old address keeps working too. Use the new one in your ads, social pages and on your cards.</p><p>The store's emails and links now use ${host}.</p>`,
    });
    return true;
  } catch (error) {
    log(`The customer was not emailed: ${error.message}`);
    return false;
  }
}

// The steps for the customer by email, so the operator does not have to retype them.
export async function emailSteps(rec) {
  const text = instructions(rec);
  if (!text) fail('This store has no own domain yet.');
  if (!rec.adminEmail) fail('This store has no owner email.');
  await sendMail({
    to: rec.adminEmail,
    subject: `Steps to use ${text.host} for ${rec.name}`,
    text: `To show ${rec.name} at ${text.host}, add one record where your domain is managed:\n\n${text.steps.map((line, index) => `${index + 1}. ${line}`).join('\n')}\n${text.rootNote ? `\nNote: ${text.rootNote}\n` : ''}\nWe will email you again when the store is live at ${text.host}.`,
    html: `<p>To show <b>${rec.name}</b> at <b>${text.host}</b>, add one record where your domain is managed:</p><ol>${text.steps.map((line) => `<li>${line}</li>`).join('')}</ol>${text.rootNote ? `<p><b>Note:</b> ${text.rootNote}</p>` : ''}<p>We will email you again when the store is live at ${text.host}.</p>`,
  });
  return true;
}

export async function removeOwnDomain(rec, log = noop) {
  const state = own(rec);
  if (!state) return { removed: false };
  const { token } = saved();
  log(`Removing ${state.host}…`);
  await removeRoute(token, state.zoneId, state.routeId);
  await removeCustomHostname(token, state.zoneId, state.hostnameId);
  if (state.status === 'live' && state.platformUrl) {
    log('Putting the store back on its first address…');
    const result = await changeEnv(
      rec,
      [{ name: 'PUBLIC_URL', value: state.platformUrl, secret: false }],
      log,
    );
    if (result.applied === 'later') await deploy(rec, log);
  }
  updateCustomer(rec.slug, {
    ownDomain: null,
    url: state.status === 'live' && state.platformUrl ? state.platformUrl : rec.url,
  });
  return { removed: true };
}

// Names still waiting: used by the background check.
export const waiting = () =>
  listCustomers().filter(
    (item) => own(item)?.status === 'pending' && Date.now() - own(item).requestedAt < GIVE_UP_AFTER,
  );
