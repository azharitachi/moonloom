// How the Console page talks to the Console server: the one-time key, the thin progress bar, and the emailed-code step.
import { toast } from '../ui/ui.js';
import { askForCode } from '../ui/dialogs.jsx';

let key = '';
try {
  key = sessionStorage.getItem('console-key') || '';
  if (window.location.hash.length > 20 && !window.location.hash.startsWith('#/')) {
    key = window.location.hash.slice(1);
    sessionStorage.setItem('console-key', key);
    window.history.replaceState(null, '', '#/');
  }
} catch {
  /* no session storage: the key stays in memory */
}
export const forgetKey = () => {
  key = '';
  try {
    sessionStorage.removeItem('console-key');
  } catch {
    /* ignore */
  }
};

// The bar across the top moves while any request is in flight, and waits a moment so quick ones do not flash it.
const bar = { count: 0, pct: 0, on: false, listeners: new Set(), start: 0, tick: 0, hide: 0 };
const bar$ = { visible: false, width: 0 };
const paint = (next) => {
  Object.assign(bar$, next);
  for (const fn of bar.listeners) fn({ ...bar$ });
};
export const watchBar = (fn) => {
  bar.listeners.add(fn);
  return () => bar.listeners.delete(fn);
};
export const barNow = () => ({ ...bar$ });
function loadBar(delta) {
  bar.count += delta;
  if (bar.count > 0 && !bar.on) {
    bar.on = true;
    clearTimeout(bar.hide);
    bar.start = setTimeout(() => {
      bar.pct = 12;
      paint({ visible: true, width: 12 });
      bar.tick = setInterval(() => {
        bar.pct += (92 - bar.pct) * 0.12;
        paint({ width: bar.pct });
      }, 250);
    }, 120);
  } else if (bar.count <= 0 && bar.on) {
    bar.on = false;
    bar.count = 0;
    clearTimeout(bar.start);
    clearInterval(bar.tick);
    if (bar$.visible) paint({ width: 100 });
    bar.hide = setTimeout(() => paint({ visible: false, width: 0 }), 280);
  }
}

async function apiOnce(method, path, body, confirm = null) {
  loadBar(1);
  try {
    const response = await fetch(path, {
      method,
      headers: {
        'x-console-key': key,
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(confirm ? { 'x-confirm-id': confirm.id, 'x-confirm-code': confirm.code } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (data.code === 'password_change_required') setTimeout(() => window.location.reload(), 800);
      if (data.code === 'consent_required' && !document.body.classList.contains('consenting'))
        setTimeout(() => window.location.reload(), 1500); // the agreement changed: show it again
      throw Object.assign(new Error(data.error || 'Something went wrong.'), {
        code: data.code,
        info: data,
      });
    }
    if (data.needsApproval) {
      // a manager's change: it is now a request for the admins, not done yet
      toast('Sent for approval. It happens when every admin approves. See My requests.');
      throw Object.assign(new Error('Sent for approval.'), { sent: true });
    }
    return data;
  } finally {
    loadBar(-1);
  }
}

// Adding or updating a store is two steps: the first try makes the server email a code, then we ask for it and send the same request again.
export async function api(method, path, body) {
  try {
    return await apiOnce(method, path, body);
  } catch (error) {
    if (error.code !== 'code_required') throw error;
    return askForCode(error.info, (confirm) => apiOnce(method, path, body, confirm));
  }
}
