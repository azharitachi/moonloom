// What every Console screen shares: who is signed in, the settings, the list of stores and each store's latest status.
// `meta` and the lists are plain objects that change in place; `emit()` tells the screens to read them again.
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '../lib/api.js';

export const ROLE_NAME = { owner: 'Owner', admin: 'Admin', manager: 'Sales partner' };
export const meta = { presets: [], settings: {}, version: '', polling: {}, me: null };
export const appState = { customers: [], st: new Map() };

let rev = 0;
let turn = 0;
const listeners = new Set();
export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const emit = () => {
  rev += 1;
  for (const fn of listeners) fn();
};
// A new "turn" makes every open screen read its data again (what render() did in the old Console).
export const refresh = () => {
  turn += 1;
  emit();
};
export const useTurn = () => {
  useSyncExternalStore(subscribe, () => turn);
  return turn;
};
export const useStore = () => {
  useSyncExternalStore(subscribe, () => rev);
  return { meta, customers: appState.customers };
};

export const isApprover = () => !!meta.me && meta.me.role !== 'manager';
export const setMe = (patch) => {
  meta.me = { ...meta.me, ...patch };
  emit();
};

export async function loadCustomers() {
  const data = await api('GET', '/api/customers');
  appState.customers = data.customers;
  meta.version = data.version;
  emit();
}
export const bySlug = (slug) => appState.customers.find((customer) => customer.slug === slug);
export const statusOf = (slug) => appState.st.get(slug)?.status;
export const baseOf = (customer) => (customer.live ? customer.url : customer.local) || '';

const pendingFetch = new Set();
// A browser keeps only six connections open to one address. Each store's status can take several seconds, so asking
// for every store at once would use all six and make every other screen wait behind them. Ask for three at a time.
const AT_ONCE = 3;
let asking = 0;
const queue = [];
const nextInLine = () => {
  while (asking < AT_ONCE && queue.length) {
    asking += 1;
    queue.shift()();
  }
};
const inLine = () =>
  new Promise((go) => {
    queue.push(go);
    nextInLine();
  });
export async function fetchStatus(slug, fresh) {
  if (pendingFetch.has(slug)) return;
  pendingFetch.add(slug);
  await inLine();
  try {
    appState.st.set(slug, await api('GET', `/api/customers/${slug}${fresh ? '?fresh=1' : ''}`));
  } catch (error) {
    appState.st.set(slug, { status: { ok: false, error: error.message }, support: {} });
  }
  asking -= 1;
  nextInLine();
  pendingFetch.delete(slug);
  emit();
}
export const forget = (slug) => {
  appState.st.delete(slug);
};
// A store's status payload, fetched the first time it is asked for (undefined until it arrives).
export function useStoreStatus(slug) {
  useStore();
  const have = appState.st.get(slug);
  useEffect(() => {
    if (slug && !appState.st.has(slug)) fetchStatus(slug);
  }, [slug, have]);
  return have;
}

// The number in the sidebar: requests that wait for this person.
export async function refreshWaiting() {
  try {
    const me = await api('GET', '/api/me');
    meta.me = { ...meta.me, ...me };
    emit();
  } catch {
    /* the badge is only a hint */
  }
}
