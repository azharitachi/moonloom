// The list of customers this machine manages: one small file per customer in customers/<slug>.json, written by
// scripts/onboard-customer.mjs. Every customer-aware script finds a customer here by (part of) the store name.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as db from './db.mjs';
import { root } from './subscription-core.mjs';
import { choose, interactive } from './prompt.mjs';

export const norm = (text) =>
  String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

export function listCustomers() {
  return db
    .all('customer')
    .map((item) => item.value)
    .filter((item) => item?.slug)
    .sort((left, right) => left.name.localeCompare(right.name));
}

export const saveCustomer = (rec) => db.put('customer', rec.slug, rec);
export const updateCustomer = (slug, patch) =>
  saveCustomer({ ...listCustomers().find((item) => item.slug === slug), ...patch });

// "acme", "Acme Traders", "ACME trad" all find the same customer. Returns the record, or throws a readable Error.
export async function findCustomer(text, { ask = false } = {}) {
  const all = listCustomers();
  if (!all.length)
    throw new Error(
      'No customers yet. Onboard one first:  node scripts/customer.mjs  (choose "Onboard a new customer")',
    );
  const currentNorm = norm(text);
  if (!currentNorm) throw new Error('Say which customer, e.g. "Acme".');
  let hits = all.filter(
    (item) =>
      item.slug === text || norm(item.slug) === currentNorm || norm(item.name) === currentNorm,
  );
  if (!hits.length)
    hits = all.filter(
      (item) => norm(item.slug).includes(currentNorm) || norm(item.name).includes(currentNorm),
    );
  if (hits.length === 1) return hits[0];
  if (!hits.length)
    throw new Error(
      `No customer matches "${text}". Customers: ${all.map((item) => item.name).join(', ')}`,
    );
  if (ask && interactive()) {
    const currentChoose = await choose(
      `"${text}" matches more than one customer:`,
      hits.map((hit) => ({ label: hit.name, hint: hit.slug })),
    );
    if (currentChoose >= 0) return hits[currentChoose];
    throw new Error('Cancelled.');
  }
  throw new Error(
    `"${text}" matches more than one customer: ${hits.map((hit) => `${hit.name} (${hit.slug})`).join(', ')}. Type more of the name.`,
  );
}

// Postgres customers: the connection string is a secret, so it is not stored in the customer record but kept apart (kind "secret").
// Looked up as DATABASE_URL_<SLUG> (e.g. DATABASE_URL_ACME) in .dev.vars / the environment, then DATABASE_URL.
export function databaseUrlFor(rec, env) {
  const saved = db.get('secret', rec.slug);
  if (saved) return saved.trim();
  return env[`DATABASE_URL_${rec.slug.toUpperCase().replace(/-/g, '_')}`] || env.DATABASE_URL || '';
}
export const saveDatabaseUrl = (slug, url) => db.put('secret', slug, String(url).trim());

// Defaults the operator sets once: the support contact shown to customers whose subscription ended, billing details, keys.
export const loadSettings = () => db.get('setting', 'main') || {};
export const saveSettings = (patch) => db.put('setting', 'main', { ...loadSettings(), ...patch });

export const appVersion = () =>
  JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version || '0';
export const slugify = (name) =>
  String(name)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, 30)
    .replace(/-+$/, '');
