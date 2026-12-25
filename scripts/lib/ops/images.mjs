// Photos served from the store's own image address (an R2 public domain).
import { loadSettings, updateCustomer } from '../customers.mjs';
import {
  cleanDomain,
  findZone,
  attachImageHost,
  detachImageHost,
  imageHostFor,
} from '../../../console/server/lib/domain.mjs';
import { fail, noop } from './shared.mjs';
import { changeEnv } from './settings.mjs';
import { deploy } from './publish.mjs';
import { why } from './checks.mjs';

// ---- photos from their own address (R2 public domain) --------------------------------------------------------------
// Gives the store's photo bucket the address <store>-img.<your domain> and tells the shop to use it for photos shoppers see.
// Switching it off sends photos through the shop again.
export async function setupImages(rec, log = noop, opts = {}) {
  if (!rec.remote) fail(`${rec.name} is not live on Cloudflare yet. Make it live first.`);
  const st = loadSettings();
  const domain = cleanDomain(st.domain);
  const token = st.cfToken || '';
  if (!domain || !token) fail('Save your domain and Cloudflare access token in Setup first.');
  const bucket = `${rec.slug}-media`;
  const host = imageHostFor(rec.slug, domain);
  log(`Checking ${domain} in your Cloudflare account…`);
  const zone = await findZone(token, domain);
  if (!zone.accountId) fail('Could not tell which Cloudflare account owns the domain.');
  if (opts.off) {
    await detachImageHost(token, { accountId: zone.accountId, bucket, host });
    const result = await changeEnv(rec, [{ name: 'MEDIA_PUBLIC_URL', value: null }], log);
    if (result.applied === 'later') await deploy(rec, log);
    updateCustomer(rec.slug, { imageHost: '' });
    log('Photos go through the shop again.');
    return { host: '', on: false };
  }
  log(`Giving the photo storage the address ${host}…`);
  try {
    await attachImageHost(token, { accountId: zone.accountId, zoneId: zone.zoneId, bucket, host });
  } catch (error) {
    fail(
      `${why(error)}\nThe access token needs "Workers R2 Storage: Edit" as well. Edit the token in Cloudflare, then try again.`,
    );
  }
  const currentChangeEnv = await changeEnv(
    rec,
    [{ name: 'MEDIA_PUBLIC_URL', value: `https://${host}`, secret: false }],
    log,
  );
  if (currentChangeEnv.applied === 'later') await deploy(rec, log);
  updateCustomer(rec.slug, { imageHost: host });
  log(
    `Photos now load from https://${host}. The first time, the address can take a few minutes to start working.`,
  );
  return { host, on: true };
}
