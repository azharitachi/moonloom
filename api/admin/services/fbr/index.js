// FBR digital invoicing for the till: the one door the rest of the app uses.
import { call, Unreachable } from '../../../shared/services/fbr/client.js';
import {
  branchRows,
  getStore,
  listProfiles,
  profileOfBranch,
  tokenFor,
} from '../../../shared/services/fbr/config.js';
import { counts } from '../../../shared/services/fbr/queue.js';
import {
  PROVINCES,
  RATES,
  SALE_TYPES,
  UOMS,
  SAMPLE_HS,
} from '../../../shared/services/fbr/rules.js';

export * as config from '../../../shared/services/fbr/config.js';
export * as queue from '../../../shared/services/fbr/queue.js';
export * as scenarios from './scenarios.js';
export {
  afterSale,
  afterRefund,
  flushDue,
  receiptInfo,
} from '../../../shared/services/fbr/queue.js';
export { getStore, requireFbr } from '../../../shared/services/fbr/config.js';

// Everything the admin screen shows in one go.
export async function overview(db, env) {
  const store = await getStore(db);
  const [profiles, branches, stats] = await Promise.all([
    listProfiles(db),
    branchRows(db),
    counts(db),
  ]);
  const out = [];
  for (const profile of profiles) {
    const isDefault = profile.id === store.default_profile;
    const mk = (mode) => {
      const currentTokenFor = tokenFor(env, mode, profile, isDefault);
      return { name: currentTokenFor.name, set: currentTokenFor.isSet };
    };
    out.push({
      ...profile,
      is_default: isDefault,
      tokens: { sandbox: mk('sandbox'), production: mk('production') },
    });
  }
  return {
    enabled: store.enabled,
    mode: store.mode,
    mock_down: store.mock_down,
    defaults: store.defaults,
    profiles: out,
    branches: branches.map((branch) => ({
      id: branch.id,
      name: branch.name,
      city: branch.city,
      active: !!Number(branch.is_active),
      profile_id: branch.profile_id || null,
      pos_id: branch.pos_id || '',
    })),
    stats,
    gateway:
      store.mode === 'mock'
        ? 'The built-in test FBR'
        : store.mode === 'sandbox'
          ? "FBR's sandbox"
          : 'FBR (live)',
  };
}

// FBR's own lists (provinces, units, sale types, HS codes), read through the business's token; built-in lists in mock mode.
const cache = new Map();
export async function reference(db, env, name, { q: search = '', saleType = '' } = {}) {
  const store = await getStore(db);
  const { profile, isDefault } = await profileOfBranch(db, null);
  const fallback = {
    provinces: PROVINCES.map((province) => ({ value: province, label: province })),
    saletypes: SALE_TYPES.map((currentSaleType) => ({
      value: currentSaleType,
      label: currentSaleType,
    })),
    uom: UOMS.map((uom) => ({ value: uom, label: uom })),
    rates: RATES.map((rate) => ({ value: rate.desc, label: rate.desc, rate: rate.value })),
    hs: SAMPLE_HS.map(([item, data]) => ({ value: item, label: `${item} · ${data}` })),
  };
  if (!fallback[name]) return { items: [], source: 'none' };
  const needle = String(search).toLowerCase();
  const filter = (rows) =>
    rows.filter((row) => !needle || row.label.toLowerCase().includes(needle)).slice(0, 60);
  if (store.mode === 'mock') return { items: filter(fallback[name]), source: 'built-in' };
  const currentTokenFor = tokenFor(env, store.mode, profile, isDefault);
  if (!currentTokenFor.isSet)
    return {
      items: filter(fallback[name]),
      source: 'built-in',
      note: `Add ${currentTokenFor.name} in the Console to read FBR's own list.`,
    };
  const ctx = { db, env, mode: store.mode, token: currentTokenFor.token };
  const key = `${store.mode}:${currentTokenFor.token.slice(-6)}:${name}:${saleType}`;
  let rows = cache.get(key);
  if (!rows || Date.now() - rows.at > 3600000) {
    try {
      let query;
      if (name === 'rates') {
        const types = (await call(ctx, 'ref/saletypes')).json || [];
        const provs = (await call(ctx, 'ref/provinces')).json || [];
        const ty = types.find(
          (type) => String(type.transactioN_DESC).toLowerCase() === String(saleType).toLowerCase(),
        );
        const pr = provs.find(
          (prov) =>
            String(prov.stateProvinceDesc).toLowerCase() ===
            String(profile?.province || '').toLowerCase(),
        );
        if (!ty || !pr) return { items: filter(fallback.rates), source: 'built-in' };
        query = {
          date: new Date().toISOString().slice(0, 10),
          transTypeId: ty.transactioN_TYPE_ID,
          originationSupplier: pr.stateProvinceCode,
        };
      }
      const response = await call(ctx, `ref/${name}`, { query, timeoutMs: 20000 });
      if (response.status !== 200 || !Array.isArray(response.json))
        return {
          items: filter(fallback[name]),
          source: 'built-in',
          note: `FBR answered ${response.status}; showing the built-in list.`,
        };
      const map = {
        provinces: (item) => ({ value: item.stateProvinceDesc, label: item.stateProvinceDesc }),
        saletypes: (item) => ({ value: item.transactioN_DESC, label: item.transactioN_DESC }),
        uom: (item) => ({ value: item.description, label: item.description }),
        rates: (item) => ({ value: item.ratE_DESC, label: item.ratE_DESC, rate: item.ratE_VALUE }),
        hs: (item) => ({ value: item.hS_CODE, label: `${item.hS_CODE} · ${item.description}` }),
      }[name];
      rows = { at: Date.now(), list: response.json.map(map) };
      cache.set(key, rows);
    } catch (error) {
      if (!(error instanceof Unreachable)) throw error;
      return {
        items: filter(fallback[name]),
        source: 'built-in',
        note: 'FBR could not be reached; showing the built-in list.',
      };
    }
  }
  return { items: filter(rows.list), source: 'fbr' };
}
