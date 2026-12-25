// Routes: setup, settings, the store list and onboarding a new store.
import { actorStore } from '../lib/actor.mjs';
import { appVersion, loadSettings, saveSettings } from '../../../scripts/lib/customers.mjs';
import * as ops from '../../../scripts/lib/ops/index.mjs';
import * as newstore from '../lib/newstore.mjs';
import { CLOUD, useSavedToken } from '../config.mjs';
import { managerSettings, seen } from '../access.mjs';
import { pickSettings, safeSettings } from '../settings.mjs';
import { locks, publicRec, startJob } from '../tasks.mjs';
import { NOT_HANDLED } from '../errors.mjs';
import { pollingConfig } from '../console-config.mjs';
import { relayInfo } from './whatsappRelay.mjs';

// ---- routes -------------------------------------------------------------------------------------------------------
// Setup, settings, the store list and onboarding.
export async function setupRoutes({ method, path, body, query, m: match }) {
  if (method === 'GET' && path === '/api/meta')
    return {
      cloud: CLOUD,
      version: appVersion(),
      polling: pollingConfig(),
      waRelay:
        actorStore.getStore()?.role === 'manager' ? null : relayInfo(actorStore.getStore()?.origin),
      presets: ops.presets(),
      tax: ops.taxChoices(),
      settings: actorStore.getStore()?.role === 'manager' ? managerSettings() : safeSettings(),
      ...(await (async () => {
        const visible = await seen();
        const list = locks
          .list()
          .filter((item) => !visible.hidden.has(String(item.key).replace(/^new:/, '')));
        return {
          running: list[0] ? { id: list[0].id, title: list[0].title } : null,
          busy: list.map((item) => ({ id: item.id, title: item.title, key: item.key })),
        };
      })()),
    };
  if (method === 'GET' && path === '/api/customers')
    return { customers: (await seen()).customers.map(publicRec), version: appVersion() };
  if (method === 'GET' && path === '/api/setup') return { checks: await ops.setupCheck() };
  if (method === 'PUT' && path === '/api/settings') {
    saveSettings(pickSettings(body));
    useSavedToken();
    return { settings: safeSettings() };
  }
  if (method === 'POST' && path === '/api/settings/check-domain') {
    const st = loadSettings();
    return await ops.checkDomainSettings(body.domain || st.domain, body.cfToken || st.cfToken);
  }
  if (method === 'POST' && path === '/api/settings/check-neon') {
    const st = loadSettings();
    return await ops.checkNeonSettings(
      body.neonKey || st.neonKey,
      body.neonProject ?? st.neonProject,
    );
  }
  if (method === 'POST' && path === '/api/setup/connect')
    return { job: startJob('Connect Cloudflare', (log) => ops.connectCloudflare(log)) };
  if (method === 'POST' && path === '/api/onboard') {
    const by = actorStore.getStore() || {};
    // the owner's own stores start at once; anyone else's store starts when its contract is signed
    if (by.role === 'owner') return { job: newstore.startNow(body, by) };
    return newstore.holdForContract(body, by, by.origin || '');
  }
  return NOT_HANDLED;
}
