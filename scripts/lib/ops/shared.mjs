// Small helpers the other operator files share.
import { createHash } from 'node:crypto';
import { UserError, env, targetFromOpts } from '../subscription-core.mjs';
import { databaseUrlFor } from '../customers.mjs';
import { PRESETS } from '../../../api/shared/services/siteConfig/presets.js';

export const noop = () => {};

export const fail = (match) => {
  throw new UserError(match);
};

export const DAY = 86400000;

export const presets = () =>
  PRESETS.map((preset) => ({ id: preset.id, name: preset.name, description: preset.description }));

export const customerTarget = (rec) =>
  rec._target || { ...targetFromOpts({}, rec), databaseUrl: databaseUrlFor(rec, env) };

// rec._target: a database picked by flags (older scripts, tests)
export const localDbId = (slug) => {
  const digest = createHash('sha1').update(`moonloom-${slug}`).digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`;
};

export const configFile = (slug) => `wrangler.${slug}.toml`;
// The store's Worker name, as written in its settings file.
export const workerName = (toml, slug) =>
  (toml.match(/^name\s*=\s*"([^"]+)"/m) || [])[1] || `${slug}-store`;
