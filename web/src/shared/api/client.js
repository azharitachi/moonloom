import { setEnded } from '../lib/subscriptionStore.js';

// Where the sign-in is kept. Normally one shared place. A window or frame named "ml-pane-…" (the Moonloom Console's side-by-side
// view) keeps its own, so you can be signed in as the admin in one pane and as a shopper in another at the same time.
const pane =
  typeof window !== 'undefined' && /^ml-pane-[\w-]+$/.test(window.name || '') ? window.name : '';
const TOKEN_KEY = pane ? `ml_token:${pane}` : 'ml_token';

const RETURN_KEY = `${TOKEN_KEY}:return`; // the owner's own sign-in, kept while they are signed in as someone else
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const hasSavedToken = () => !!localStorage.getItem(RETURN_KEY);
// Switch to another person's sign-in, remembering the current one so "Return to my account" can bring it back.
export function switchTo(token) {
  const own = localStorage.getItem(TOKEN_KEY);
  if (own && !localStorage.getItem(RETURN_KEY)) localStorage.setItem(RETURN_KEY, own);
  localStorage.setItem(TOKEN_KEY, token);
}
export function switchBack() {
  const own = localStorage.getItem(RETURN_KEY);
  localStorage.removeItem(RETURN_KEY);
  if (own) localStorage.setItem(TOKEN_KEY, own);
  else localStorage.removeItem(TOKEN_KEY);
  return !!own;
}
export const setToken = (token) => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(RETURN_KEY); // signing out ends everything
  }
};

// Every change (POST/PUT/PATCH/DELETE) carries a short-lived token the server hands to this app only.
let appToken = '';
let appTokenUntil = 0;
async function getAppToken(force = false) {
  if (!force && appToken && Date.now() < appTokenUntil) return appToken;
  const res = await fetch('/api/app-token', { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return ''; // the server will say so if the action needed it
  appToken = data.token;
  appTokenUntil = Date.now() + Math.max(60, data.expiresIn - 60) * 1000;
  return appToken;
}

// How many requests are in flight right now. The thin bar at the top of the page listens to this.
let inflight = 0;
const watchers = new Set();
const bump = (number) => {
  inflight += number;
  watchers.forEach((watcher) => watcher(inflight));
};
export const watchLoading = (callback) => {
  watchers.add(callback);
  callback(inflight);
  return () => watchers.delete(callback);
};

// Asking the same thing twice at the same moment (the menu, the home page and the category bar all want the categories) sends ONE
// request and shares the answer. Shop data that changes rarely (categories, deals, settings) is also remembered for a short while.
// Any change (POST/PUT/PATCH/DELETE) forgets everything remembered, and signing in or out starts fresh (the key holds the token).
const shared = new Map(); // key -> { promise, until }
const KEEP = [
  [/^\/categories(\?|$)/, 60000],
  [/^\/deals(\?|$)/, 30000],
  [/^\/settings(\?|$)/, 30000],
  [/^\/account$/, 20000], // the shopper's profile, addresses and preferences: the listing, checkout and account pages all use it
  [/^\/filters(\?|$)/, 60000],
];
// POST requests that change nothing the shop remembers (page views, price quotes, sign-in, the app token...)
const READ_ONLY =
  /^\/(app-token|auth\/|cart\/quote|branches\/options|products\/[^/]+\/view$|orders\/track$)/;
const keepFor = (path) => KEEP.find(([re]) => re.test(path))?.[1] || 0;

// Single place that talks to the Worker API. Throws Error(message) on failures.
export async function request(path, opts = {}) {
  const method = opts.method || 'GET';
  if (method !== 'GET') {
    if (!READ_ONLY.test(path)) shared.clear(); // a change may alter what was remembered; a page view or a price quote cannot

    return track(path, opts);
  }
  const key = `${getToken() || ''} ${path}`;
  const hit = shared.get(key);
  if (hit && (hit.until === 0 || Date.now() < hit.until)) return structuredClone(await hit.promise);
  const promise = track(path, opts);
  const keep = keepFor(path);
  const entry = { promise, until: keep ? Date.now() + keep : 0 };
  shared.set(key, entry);
  promise.then(
    () => {
      if (!keep && shared.get(key) === entry) shared.delete(key); // only shared while in flight
    },
    () => shared.get(key) === entry && shared.delete(key), // a failure is never remembered
  );
  return structuredClone(await promise);
}

async function track(path, opts) {
  bump(1);
  try {
    return await run(path, opts);
  } finally {
    bump(-1);
  }
}

async function run(path, { method = 'GET', body, form } = {}) {
  const writes = method !== 'GET';
  const send = async (forceToken) => {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (writes) {
      const currentAppToken = await getAppToken(forceToken);
      if (currentAppToken) headers['X-App-Token'] = currentAppToken;
    }
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(`/api${path}`, { method, headers, body: payload });
    // Staff sign-ins last 30 minutes from the last use: the server hands back a renewed token while we are working.
    const fresh = res.headers.get('x-refreshed-token');
    if (fresh && token && getToken() === token) setToken(fresh);
    return { res, data: await res.json().catch(() => ({})) };
  };

  let { res, data } = await send(false);
  if (!res.ok && data.details?.code === 'app_token') ({ res, data } = await send(true)); // token expired: get a new one once
  if (!res.ok) {
    // The deployment's subscription ended. Admins are told why (and who to contact); shoppers only see "back soon".
    if (res.status === 403 && data.details?.code === 'subscription_expired') setEnded(data.details);
    if (res.status === 503 && data.details?.code === 'maintenance')
      window.dispatchEvent(new Event('moonloom:maintenance'));
    // the store has served all the visits its plan allows today: shoppers get a friendly page until tomorrow
    if (res.status === 429 && data.details?.code === 'daily_limit')
      window.dispatchEvent(
        new CustomEvent('moonloom:busy', {
          detail: { retryAfter: Number(res.headers.get('retry-after')) || 0 },
        }),
      );
    // the sign-in was refused although we sent one: it ended (staff: 30 minutes without use)
    if (res.status === 401 && getToken() && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('moonloom:session-ended'));
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}

export const toQuery = (params = {}) => {
  const currentParams = new URLSearchParams();
  Object.entries(params).forEach(
    ([key, value]) =>
      value !== undefined && value !== '' && value !== null && currentParams.set(key, value),
  );
  const string = currentParams.toString();
  return string ? `?${string}` : '';
};
