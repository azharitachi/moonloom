// Settings ("environment variables") that can differ from one customer's store to the next.
// Plain settings are written into that store's wrangler.<slug>.toml ([vars]); secret ones (keys, passwords) are sent to Cloudflare
// as secrets. A private copy of both is kept in the console's database so the Console can show what is
// set, run the store on this computer with the same values, and re-apply them. Secret values are never shown again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as db from './db.mjs';
import { root } from './subscription-core.mjs';

const dir = join(root, 'customers');

// What an operator may set from the Console. `label`/`help` are plain language; `name` is the real variable.
export const CATALOG = [
  {
    name: 'CATALOG_MODE',
    secret: false,
    label: 'Large-shop mode',
    help: 'Type indexed to switch this store to large-shop mode: the catalog is searched in the database through a ready-made index instead of being held in memory. Use it for stores with more than 10,000 products. Leave empty for normal stores. After switching on, the first index is built within a few minutes (the shop keeps working the normal way until then). Changes an admin makes show within seconds (up to 15 seconds on other servers); stock on listing pages follows sales within 5 minutes.',
    example: 'indexed',
    group: 'Performance',
  },
  {
    name: 'MEDIA_PUBLIC_URL',
    secret: false,
    label: 'Photo address',
    help: "The public address of this store's photo storage, for example https://acme-img.yourdomain.com. Shoppers then get photos from Cloudflare's cache and the shop is not run for each one. Set it from the store's Address tab.",
    example: 'https://acme-img.yourdomain.com',
    group: 'Photos',
  },
  {
    name: 'FBR_SANDBOX_TOKEN',
    secret: true,
    label: 'FBR sandbox token',
    help: "The test token from FBR's IRIS portal (Digital Invoicing). Used while the store is in sandbox mode. For another business in the same store the name ends with that business's key, for example FBR_SANDBOX_TOKEN_ACME.",
    example: 'xxxxxxxx-xxxx-xxxx',
    group: 'FBR',
  },
  {
    name: 'FBR_PRODUCTION_TOKEN',
    secret: true,
    label: 'FBR production token',
    help: 'The live token FBR issues after the sandbox scenarios pass. Used only in production mode.',
    example: 'xxxxxxxx-xxxx-xxxx',
    group: 'FBR',
  },
  {
    name: 'RESEND_API_KEY',
    secret: true,
    label: 'Email sending key',
    help: 'Lets this store send emails (order confirmations and so on). Get it from resend.com.',
    example: 're_xxxxxxxx',
    group: 'Email',
  },
  {
    name: 'WHATSAPP_TOKEN',
    secret: true,
    label: 'WhatsApp access token',
    help: 'The permanent access token of your WhatsApp Business account (Meta Business settings → System users). Lets this store send order messages from your number. Set it together with the phone number ID.',
    example: 'EAAG…',
    group: 'WhatsApp',
  },
  {
    name: 'WHATSAPP_PHONE_ID',
    label: 'WhatsApp phone number ID',
    help: 'The ID of the sending number (Meta developer app → WhatsApp → API setup). Not the phone number itself.',
    example: '109876543210987',
    group: 'WhatsApp',
  },
  {
    name: 'WHATSAPP_APP_SECRET',
    secret: true,
    label: 'WhatsApp app secret',
    help: 'Used to check that delivery reports really come from WhatsApp (Meta developer app → Settings → Basic). With a shared number it is the same on every store and is also saved once under Setup.',
    group: 'WhatsApp',
  },
  {
    name: 'WHATSAPP_VERIFY_TOKEN',
    secret: true,
    label: 'WhatsApp webhook check word',
    help: 'Only for a store with its own number: any long word you make up, typed in Meta together with the webhook address https://<this shop>/api/whatsapp/webhook. With the shared number, leave it empty: the Console receives the reports.',
    group: 'WhatsApp',
  },
  {
    name: 'WHATSAPP_TEMPLATE_LANG',
    label: 'WhatsApp template language',
    help: 'The language code the message templates were approved in.',
    example: 'en',
    fallback: 'en',
    group: 'WhatsApp',
  },
  {
    name: 'PUBLIC_URL',
    label: 'Shop address in emails',
    help: "The web address used for links inside emails. Leave empty to use the shop's own address.",
    example: 'https://shop.acme.pk',
    group: 'Email',
    kind: 'url',
  },
  {
    name: 'GUARD_ADMIN_WRITES',
    label: 'Protect admin changes',
    help: "On: changes can only come from the store's own admin screen. Leave On unless support tells you otherwise.",
    options: ['on', 'off'],
    fallback: 'on',
    group: 'Security',
  },
  {
    name: 'GUARD_ORDERS',
    label: 'Protect orders',
    help: "On: orders can only be placed from the store's own shop screen.",
    options: ['on', 'off'],
    fallback: 'on',
    group: 'Security',
  },
  {
    name: 'ORDER_LIMIT_PER_HOUR',
    label: 'Orders per person per hour',
    help: 'The most orders one person (one internet address) can place in an hour. 0 means no limit.',
    example: '10',
    fallback: '10',
    kind: 'number',
    group: 'Security',
  },
  {
    name: 'APP_ORIGINS',
    label: 'Extra shop addresses',
    help: 'If the shop is reachable on more than one web address (for example its own domain), list them here separated by commas.',
    example: 'https://www.acme.pk,https://acme.pk',
    group: 'Security',
  },
  {
    name: 'TURNSTILE_SITE_KEY',
    label: 'Checkout CAPTCHA: site key',
    help: 'Cloudflare Turnstile (free) stops bots at checkout. It needs both the site key and the secret key.',
    example: '0x4AAAA…',
    group: 'Security',
  },
  {
    name: 'TURNSTILE_SECRET',
    secret: true,
    label: 'Checkout CAPTCHA: secret key',
    help: 'The matching secret key from Cloudflare Turnstile.',
    group: 'Security',
  },
  {
    name: 'APP_SECRET',
    secret: true,
    label: 'App token key',
    help: "Signs the short-lived token only the store app can get. Normally leave empty: the store's own security key is used.",
    group: 'Security',
  },
];
export const MANAGED = [
  {
    name: 'JWT_SECRET',
    label: 'Security key',
    help: 'Created automatically and unique to each store.',
  },
  { name: 'DB_DRIVER', label: 'Database type', help: 'Chosen when the store was set up.' },
  {
    name: 'DATABASE_URL',
    label: 'Postgres connection',
    help: 'Only for Postgres stores. Saved when the store is set up.',
  },
];
const RESERVED = new Set([
  ...MANAGED.map((item) => item.name),
  'DB',
  'MEDIA',
  'ASSETS',
  'RESEND_API_URL',
  'TURNSTILE_VERIFY_URL',
]);

// Stores with more products than this should use large-shop mode (CATALOG_MODE = indexed); the Console warns about it.
export const LARGE_SHOP_AT = 10000;
// The catalog load grows with variants (a dress in 6 sizes and 5 colours is 30 of them), so a store with many variants is large too.
export const LARGE_SHOP_VARIANTS_AT = 30000;
export const isLargeShop = (slug) =>
  String(loadEnv(slug).vars.CATALOG_MODE || '').toLowerCase() === 'indexed';

export function loadEnv(slug) {
  const touched = db.get('env', slug) || {};
  return { vars: touched.vars || {}, secrets: touched.secrets || {} };
}
export const saveEnv = (slug, data) =>
  db.put('env', slug, { vars: data.vars, secrets: data.secrets });

// Returns the cleaned value (string) or throws an Error with a plain message.
export function checkName(name) {
  if (!/^[A-Z][A-Z0-9_]{1,60}$/.test(name))
    throw new Error(
      `"${name}" is not a valid name. Use capital letters, numbers and underscores, starting with a letter.`,
    );
  if (RESERVED.has(name))
    throw new Error(`${name} is managed by eStore Operations and cannot be changed here.`);
}
export function check(name, value, secret) {
  checkName(name);
  const text = String(value ?? '').trim();
  if (/[\r\n]/.test(text)) throw new Error(`${name}: the value must be on one line.`);
  if (text.length > 2000) throw new Error(`${name}: the value is too long.`);
  const item = CATALOG.find((entry) => entry.name === name);
  if (item?.options && !item.options.includes(text.toLowerCase()))
    throw new Error(`${name} must be one of: ${item.options.join(', ')}.`);
  if (item?.kind === 'number' && !/^\d{1,6}$/.test(text))
    throw new Error(`${item.label} must be a whole number (0 or more).`);
  if (item?.kind === 'url' && text && !/^https?:\/\/[^\s]+$/.test(text))
    throw new Error(`${item.label} must start with http:// or https://`);
  return item?.options ? text.toLowerCase() : text;
}

// The block of plain settings inside the store's wrangler file, replaced as a whole each time.
const START = '# >>> moonloom settings (written by the Console; edit them there)';
const END = '# <<< moonloom settings';
export function withVarsBlock(toml, vars) {
  const lines = Object.entries(vars).map(
    ([key, value]) => `${key} = ${JSON.stringify(String(value))}`,
  );
  const block = lines.length ? `${START}\n${lines.join('\n')}\n${END}` : '';
  const re = new RegExp(
    `\\n?${START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
  );
  if (re.test(toml)) return toml.replace(re, block ? `\n${block}` : '');
  if (!block) return toml;
  if (/^DB_DRIVER = .*$/m.test(toml)) return toml.replace(/^(DB_DRIVER = .*)$/m, `$1\n${block}`);
  if (/^\[vars\]\s*$/m.test(toml)) return toml.replace(/^(\[vars\]\s*)$/m, `$1\n${block}`);
  return `${toml.trimEnd()}\n\n[vars]\n${block}\n`;
}

// A file of NAME="value" lines that `wrangler dev` reads, so a store running on this computer gets its own values.
export function writeLocalEnvFile(slug) {
  const { vars, secrets } = loadEnv(slug);
  const all = { ...vars, ...secrets };
  if (!Object.keys(all).length) return null;
  mkdirSync(dir, { recursive: true });
  const item = join(dir, `${slug}.local.env`);
  writeFileSync(
    item,
    `${Object.entries(all)
      .map(([key, value]) => `${key}=${JSON.stringify(String(value))}`)
      .join('\n')}\n`,
    { mode: 0o600 },
  );
  return item;
}
