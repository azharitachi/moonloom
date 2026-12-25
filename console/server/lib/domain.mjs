// Own web address (a subdomain of a domain you own) + Cloudflare Turnstile for one store.
// Talks to the Cloudflare API with a token the operator saved in Setup. Needed token permissions:
//   Account > Turnstile > Edit      Zone > Zone > Read
import { UserError } from '../../../scripts/lib/subscription-core.mjs';

const API = process.env.CF_API_BASE || 'https://api.cloudflare.com/client/v4'; // the override is for tests
const fail = (match) => {
  throw new UserError(match);
};

export const cleanDomain = (domain) =>
  String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/^\*?\./, '');
export const validDomain = (data) =>
  /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(data);
const cleanSub = (sub) =>
  String(sub || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
export const hostFor = (slug, domain, sub) => `${cleanSub(sub) || slug}.${cleanDomain(domain)}`;

async function cf(token, method, path, body) {
  let res;
  let json;
  try {
    res = await fetch(API + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    json = await res.json();
  } catch (error) {
    fail(
      `Could not reach Cloudflare (${String(error.message).split('\n')[0]}). Check this computer's internet connection.`,
    );
  }
  if (!json?.success) {
    const msg =
      (json?.errors || []).map((error) => error.message).join('; ') || `HTTP ${res.status}`;
    if (res.status === 401 || res.status === 403)
      fail(
        `Cloudflare did not accept the access token (${msg}). Make a token with "Turnstile: Edit" (account) and "Zone: Read" permissions and save it in Setup.`,
      );
    fail(`Cloudflare said: ${msg}`);
  }
  return json.result;
}

// Finds the domain in the Cloudflare account the token belongs to.
export async function findZone(token, domain) {
  const zones = await cf(token, 'GET', `/zones?name=${encodeURIComponent(domain)}`);
  const zone = zones?.[0];
  if (!zone)
    fail(
      `${domain} is not in the Cloudflare account this token belongs to. Add the domain to Cloudflare first (Websites → Add a domain), or save a token from the right account.`,
    );
  return { zoneId: zone.id, accountId: zone.account?.id, status: zone.status };
}

export async function checkAccess(token, domain) {
  if (!token) fail('Save the Cloudflare access token first.');
  if (!validDomain(domain)) fail('The domain does not look right. Use something like keeptab.app');
  const zone = await findZone(token, domain);
  // the Turnstile permission is only seen when it is used: list widgets
  await cf(token, 'GET', `/accounts/${zone.accountId}/challenges/widgets?per_page=5`);
  return zone;
}

// Creates the store's own Turnstile widget for `hosts`, or widens the existing one. Returns { sitekey, secret|'' , created }.
export async function ensureWidget(token, accountId, { name, hosts, sitekey }) {
  if (sitekey) {
    const cur = await cf(token, 'GET', `/accounts/${accountId}/challenges/widgets/${sitekey}`);
    const domains = [...new Set([...(cur.domains || []), ...hosts])];
    await cf(token, 'PUT', `/accounts/${accountId}/challenges/widgets/${sitekey}`, {
      name: cur.name || name,
      domains,
      mode: cur.mode || 'managed',
    });
    return { sitekey, secret: cur.secret || '', created: false };
  }
  const item = await cf(token, 'POST', `/accounts/${accountId}/challenges/widgets`, {
    name,
    domains: hosts,
    mode: 'managed',
  });
  if (!item?.sitekey || !item?.secret)
    fail('Cloudflare did not return the Turnstile keys. Try again.');
  return { sitekey: item.sitekey, secret: item.secret, created: true };
}

export async function deleteWidget(token, accountId, sitekey) {
  try {
    await cf(token, 'DELETE', `/accounts/${accountId}/challenges/widgets/${sitekey}`);
  } catch (error) {
    if (!/not found|does not exist|invalid sitekey/i.test(error.message)) throw error;
  }
}

// The store's wrangler file: a top-level `routes` entry that makes Cloudflare attach the domain (DNS record and certificate included) when publishing.
const MARK = '# moonloom:address';
export function withRoute(toml, host) {
  const re = new RegExp(`\\n?${MARK}\\n[^\\n]*\\n`, 'g');
  const clean = toml.replace(re, '\n');
  if (!host) return clean;
  const block = `${MARK}\nroutes = [{ pattern = "${host}", custom_domain = true }]\n`;
  if (/^compatibility_date.*$/m.test(clean))
    return clean.replace(/^(compatibility_date.*)$/m, `$1\n${block}`);
  return `${block}${clean}`;
}

// A store's photo bucket gets its own public address, so Cloudflare's cache serves the photos and the shop's Worker is not run for them.
// One bucket can have one such address, so every store gets its own: <store>-img.<your domain> (one level deep, so the
// domain's ordinary certificate covers it). Needs a token with "Workers R2 Storage: Edit".
export const imageHostFor = (slug, domain) => `${slug}-img.${cleanDomain(domain)}`;
export async function attachImageHost(token, { accountId, zoneId, bucket, host }) {
  const base = `/accounts/${accountId}/r2/buckets/${bucket}/domains/custom`;
  let have = [];
  try {
    have = (await cf(token, 'GET', base))?.domains || [];
  } catch (error) {
    if (!/not found/i.test(error.message)) throw error;
  }
  if (have.some((item) => item.domain === host)) return { host, created: false };
  await cf(token, 'POST', base, { domain: host, zoneId, enabled: true, minTLS: '1.2' });
  return { host, created: true };
}
export async function detachImageHost(token, { accountId, bucket, host }) {
  try {
    await cf(token, 'DELETE', `/accounts/${accountId}/r2/buckets/${bucket}/domains/custom/${host}`);
  } catch (error) {
    if (!/not found|does not exist/i.test(error.message)) throw error;
  }
}

// ---- a customer's own domain (Cloudflare for SaaS "custom hostnames") -------------------------------------------------
// Needs on the saved token: Zone > SSL and Certificates > Edit, Zone > Workers Routes > Edit, Zone > DNS > Edit, and
// Cloudflare for SaaS switched on for the operator's domain (Websites → the domain → SSL/TLS → Custom Hostnames).
// What the customer points their name at: a name under the operator's domain that has no server behind it.
export const edgeHost = (domain) => `shops.${cleanDomain(domain)}`;
// "acme.com" and "acme.com.pk" cannot take a CNAME at most DNS providers; "www.acme.com" or "shop.acme.com" can.
// The part the customer bought: "acme.pk", or "acme.com.pk" where the ending has two parts.
export const baseDomain = (host) => {
  const labels = host.split('.');
  const two =
    labels.length >= 3 &&
    /^(com|co|net|org|edu|gov|ac)$/.test(labels.at(-2)) &&
    labels.at(-1).length === 2;
  return labels.slice(two ? -3 : -2).join('.');
};
// "acme.com" and "acme.com.pk" cannot take a CNAME at most DNS providers; "www.acme.com" or "shop.acme.com" can.
export const looksLikeRoot = (host) => host === baseDomain(host);
const saasHint = (error) => {
  if (/custom hostnames?.*(not|enable)|saas|1400|1401|1402|1403/i.test(error.message))
    fail(
      `${error.message}\nCloudflare for SaaS is probably not switched on for your domain yet: open the domain in Cloudflare → SSL/TLS → Custom Hostnames and turn it on (the first 100 names are free).`,
    );
  throw error;
};

// Makes the shared target name and tells Cloudflare it is where custom names are sent. Safe to repeat.
export async function ensureEdge(token, { zoneId, domain }) {
  const name = edgeHost(domain);
  const have = await cf(
    token,
    'GET',
    `/zones/${zoneId}/dns_records?name=${encodeURIComponent(name)}`,
  );
  if (!have?.length)
    await cf(token, 'POST', `/zones/${zoneId}/dns_records`, {
      type: 'AAAA',
      name,
      content: '100::', // nothing is behind it: the store's Worker answers before it matters
      proxied: true,
      comment: 'Moonloom: target for customers’ own domains',
    });
  try {
    const cur = await cf(token, 'GET', `/zones/${zoneId}/custom_hostnames/fallback_origin`);
    if (cur?.origin === name) return name;
  } catch {
    /* none set yet */
  }
  try {
    await cf(token, 'PUT', `/zones/${zoneId}/custom_hostnames/fallback_origin`, { origin: name });
  } catch (error) {
    saasHint(error);
  }
  return name;
}

// Asks Cloudflare to answer for the customer's name, with a free certificate. Returns { id, status, ssl }.
export async function addCustomHostname(token, zoneId, host) {
  try {
    const out = await cf(token, 'POST', `/zones/${zoneId}/custom_hostnames`, {
      hostname: host,
      ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
    });
    return { id: out.id, status: out.status, ssl: out.ssl?.status || '' };
  } catch (error) {
    if (!/duplicate|already exists/i.test(error.message)) saasHint(error);
    const list = await cf(
      token,
      'GET',
      `/zones/${zoneId}/custom_hostnames?hostname=${encodeURIComponent(host)}`,
    );
    if (!list?.[0]) throw error;
    return { id: list[0].id, status: list[0].status, ssl: list[0].ssl?.status || '' };
  }
}
export async function readCustomHostname(token, zoneId, id) {
  const out = await cf(token, 'GET', `/zones/${zoneId}/custom_hostnames/${id}`);
  return {
    status: out.status,
    ssl: out.ssl?.status || '',
    problems: [
      ...(out.verification_errors || []),
      ...(out.ssl?.validation_errors || []).map((item) => item.message),
    ],
  };
}
export async function removeCustomHostname(token, zoneId, id) {
  try {
    await cf(token, 'DELETE', `/zones/${zoneId}/custom_hostnames/${id}`);
  } catch (error) {
    if (!/not found|does not exist|invalid/i.test(error.message)) throw error;
  }
}

// The customer's name goes to this store's Worker. Returns the route id. Safe to repeat.
export async function ensureRoute(token, zoneId, host, script) {
  const pattern = `${host}/*`;
  const routes = await cf(token, 'GET', `/zones/${zoneId}/workers/routes`);
  const have = (routes || []).find((item) => item.pattern === pattern);
  if (have?.script === script) return have.id;
  if (have) {
    await cf(token, 'PUT', `/zones/${zoneId}/workers/routes/${have.id}`, { pattern, script });
    return have.id;
  }
  return (await cf(token, 'POST', `/zones/${zoneId}/workers/routes`, { pattern, script })).id;
}
export async function removeRoute(token, zoneId, id) {
  try {
    await cf(token, 'DELETE', `/zones/${zoneId}/workers/routes/${id}`);
  } catch (error) {
    if (!/not found|does not exist/i.test(error.message)) throw error;
  }
}
