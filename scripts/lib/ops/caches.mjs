// What a store remembers, and how to make it forget.
//
// A store remembers in three places:
//   1. Inside each running Worker instance: the catalogue, settings, deals and small lists (api/shared/lib/memo.js).
//      They are kept per instance, so they cannot be listed from here; they drop themselves when the data version goes up.
//   2. The shared cache (Workers KV, large-shop mode): search answers and filter counts, stored under keys that include the data version.
//   3. The product index in the store's own database (large-shop mode).
// "Raise the data version" is the one switch that makes all three stale at once: every instance drops what it remembered at its
// next request, old KV keys are never asked for again, and the index rebuilds. Deleting KV keys only frees space or removes one answer.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, root } from '../subscription-core.mjs';
import { configFile, customerTarget } from './shared.mjs';
import { indexStatus, nudgeIndex } from './largeshop.mjs';

const API = 'https://api.cloudflare.com/client/v4';
const MAX_LISTED = 200;

// the id of the store's shared-cache namespace, from its settings file ('' when it has none)
export function kvNamespaceOf(rec) {
  const file = join(root, rec.config || configFile(rec.slug));
  if (!existsSync(file)) return '';
  const blocks = readFileSync(file, 'utf8')
    .split(/\[\[kv_namespaces\]\]/)
    .slice(1);
  const block = blocks.find((text) => /binding\s*=\s*"CACHE"/.test(text.split(/\n\[/)[0]));
  return /id\s*=\s*"([a-f0-9]{32})"/.exec(block || '')?.[1] || '';
}

const headers = (token) => ({
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});
async function cloudflare(path, { token, method = 'GET', body, fetchFn = fetch }) {
  const res = await fetchFn(`${API}${path}`, {
    method,
    headers: headers(token),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    const why = (data.errors?.[0]?.message || `HTTP ${res.status}`).slice(0, 160);
    throw new Error(
      res.status === 401 || res.status === 403
        ? `Cloudflare did not allow it (${why}). The access token needs "Workers KV Storage: Edit".`
        : `Cloudflare said: ${why}`,
    );
  }
  return data;
}

// The shared cache: how many answers it holds and the first ones (name, when it expires on its own).
async function listKv({ token, account, namespace, fetchFn }) {
  const keys = [];
  let cursor = '';
  let more = false;
  do {
    // eslint-disable-next-line no-await-in-loop
    const data = await cloudflare(
      `/accounts/${account}/storage/kv/namespaces/${namespace}/keys?limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      { token, fetchFn },
    );
    keys.push(...(data.result || []));
    cursor = data.result_info?.cursor || '';
    more = !!cursor && keys.length >= 5000;
  } while (cursor && keys.length < 5000);
  return {
    count: keys.length,
    countIsMinimum: more,
    keys: keys.slice(0, MAX_LISTED).map((item) => ({
      name: item.name,
      expiresAt: item.expiration ? new Date(item.expiration * 1000).toISOString() : '',
    })),
  };
}

export async function dataVersion(rec) {
  const conn = await connect(customerTarget(rec));
  try {
    return Number((await conn.rows('SELECT n FROM store_version WHERE id = 1'))[0]?.n || 0);
  } catch {
    return null; // an old database without the table
  } finally {
    await conn.close();
  }
}

// Everything the Console can show about one store's caches.
export async function storeCaches(rec, { token, account, fetchFn = fetch } = {}) {
  const out = { dataVersion: await dataVersion(rec), index: await indexStatus(rec), kv: null };
  const namespace = kvNamespaceOf(rec);
  if (!namespace) {
    out.kv = {
      available: false,
      reason: 'This store has no shared cache (it is made when large-shop mode is switched on).',
    };
    return out;
  }
  if (!token || !account) {
    out.kv = { available: false, reason: 'Connect Cloudflare (Setup) to list the shared cache.' };
    return out;
  }
  try {
    out.kv = {
      available: true,
      namespace,
      ...(await listKv({ token, account, namespace, fetchFn })),
    };
  } catch (error) {
    out.kv = { available: false, reason: error.message };
  }
  return out;
}

// Makes the store forget everything it remembered (all three places). Returns the new data version.
export async function invalidateAll(rec) {
  const conn = await connect(customerTarget(rec));
  let next = null;
  try {
    await conn.exec('UPDATE store_version SET n = n + 1 WHERE id = 1;');
    next = Number((await conn.rows('SELECT n FROM store_version WHERE id = 1'))[0]?.n || 0);
  } finally {
    await conn.close();
  }
  nudgeIndex(rec).catch(() => {}); // starts the index rebuild now instead of at the next scheduled job
  return next;
}

// Deletes some answers from the shared cache (names), or all of them (names omitted).
export async function clearKv(rec, names, { token, account, fetchFn = fetch }) {
  const namespace = kvNamespaceOf(rec);
  if (!namespace) throw new Error('This store has no shared cache.');
  if (!token || !account) throw new Error('Connect Cloudflare (Setup) first.');
  let deleted = 0;
  const remove = async (list) => {
    if (!list.length) return;
    await cloudflare(`/accounts/${account}/storage/kv/namespaces/${namespace}/bulk/delete`, {
      token,
      method: 'POST',
      body: list,
      fetchFn,
    });
    deleted += list.length;
  };
  if (names?.length) {
    for (let index = 0; index < names.length; index += 1000)
      // eslint-disable-next-line no-await-in-loop
      await remove(names.slice(index, index + 1000));
    return deleted;
  }
  let cursor = '';
  do {
    // eslint-disable-next-line no-await-in-loop
    const data = await cloudflare(
      `/accounts/${account}/storage/kv/namespaces/${namespace}/keys?limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      { token, fetchFn },
    );
    // eslint-disable-next-line no-await-in-loop
    await remove((data.result || []).map((item) => item.name));
    cursor = data.result_info?.cursor || '';
  } while (cursor);
  return deleted;
}
