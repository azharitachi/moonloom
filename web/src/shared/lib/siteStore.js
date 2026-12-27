import { catalogApi } from '../api/catalogApi.js';
import { setCurrency } from './format.js';
import { applyBranding, applyTheme } from './theme.js';
import { withSeason } from '../../../../api/shared/lib/seasons.js';

// Public settings + the admin-configured site look, loaded once before the app renders.
export const FALLBACK = {
  storeName: 'Store',
  shippingFee: 0,
  freeShippingOver: 0,
  whatsapp: '',
  // the "shop" and "staff" parts load after the page opens; until then everything is off
  branches: false,
  slots: false,
  waUpdates: false,
  restaurant: false,
  appointments: false,
  appointmentsWord: 'Stylist',
  appointmentsOnly: false,
  kitchenOpen: true,
  prepMinutes: 30,
  rx: false,
  inbox: false,
  tax: null,
  loyalty: null,
  pos: false,
  warehouses: false,
  stock: false,
  fbr: false,
  authority: null,
  payOnline: false,
  integrations: { couriers: false, allowed: [], payments: false },
  site: {
    brand: { name: 'Store', tagline: '', mark: '●', logo_url: '', show_name: true },
    theme: {
      primary: '#4a2160',
      accent: '#d9466f',
      background: '#fbf8f6',
      text: '#2a1a33',
      radius: 'soft',
      font: 'system',
    },
    header: { layout: 'left', style: 'brand' },
    cards: { style: 'bordered', ratio: 'square', hover_swap: false, show_swatches: false },
    currency: { symbol: 'Rs.', position: 'before', locale: 'en-PK' },
    layout: 'classic',
    seasonal: { id: '', on: false, from: '', to: '' },
    announcement: '',
    hero: { enabled: false },
    listing: { style: 'grid', switcher: true, header: 'plain' },
    filter_ui: {
      position: 'side',
      style: 'card',
      density: 'comfortable',
      show_counts: true,
      open_first: 3,
      scheme: 'theme',
      colors: { bg: '#ffffff', text: '#2a1a33', accent: '#4a2160' },
    },
    sections: [],
    perks: [],
    nav: {
      show_new: true,
      new_label: 'New in',
      show_sale: true,
      sale_label: 'Sale',
      bottom_bar: 'bar',
    },
    footer: { style: 'dark', about: '', email: '', phone: '', address: '', hours: '', links: [] },
    options: { option1: 'Size', option2: 'Color', extra: [] },
    wording: {
      search_placeholder: 'Search products',
      empty_cart: 'Add something you like.',
      not_found: 'Page not found.',
    },
  },
};

// Fills every missing part of the look, one level deep, so an older or partial answer never leaves a page with undefined:
// { filter_ui: { position: 'top' } } still gets the default scheme and colours.
function withDefaults(site) {
  const out = { ...FALLBACK.site, ...(site || {}) };
  for (const [key, value] of Object.entries(FALLBACK.site)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const got = out[key];
      out[key] =
        got && typeof got === 'object' && !Array.isArray(got) ? { ...value, ...got } : value;
    }
  }
  out.filter_ui.colors = { ...FALLBACK.site.filter_ui.colors, ...(out.filter_ui.colors || {}) };
  return out;
}

let current = FALLBACK;

export const getSettings = () => current;

// Screens re-draw when more of the settings arrive (see hooks/useSettings.js).
const listeners = new Set();
export const subscribeSettings = (fn) => (listeners.add(fn), () => listeners.delete(fn));
const announce = () => listeners.forEach((fn) => fn());

export function setSettings(next) {
  next = { ...next, site: withSeason(withDefaults(next.site)) };
  current = next;
  queueMicrotask(announce);
  setCurrency(next.site.currency);
  applyTheme(next.site);
  applyBranding(next.site);
}

// Fetches one more part of the settings and adds it to what the screens already have, without touching the look.
const pending = new Map();
function loadPart(part) {
  if (!pending.has(part))
    pending.set(
      part,
      catalogApi
        .settings(part)
        .then((got) => {
          current = { ...current, ...got, site: current.site };
          announce();
        })
        .catch(() => {
          /* keep what we have; the next screen tries again */
        })
        .finally(() => pending.delete(part)),
    );
  return pending.get(part);
}
export const loadStaffPart = () => loadPart('staff');

// The look and the shop's switches are both needed by every page, so they come in one request.
const FIRST_PARTS = 'core,shop';

// Loads the store's own settings and look. If the answer is slow (a cold start) the page opens with the plain look after 4 seconds,
// but the request is kept going and the real look is applied the moment it arrives, so a slow start never leaves the store unstyled.
export async function loadSettings() {
  const apply = (loaded) => setSettings({ ...current, ...loaded });
  const request = catalogApi.settings(FIRST_PARTS);
  try {
    apply(
      await Promise.race([
        request,
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
      ]),
    );
  } catch {
    setSettings(FALLBACK);
    retryLate(request, apply);
  }
}
function retryLate(first, apply) {
  const done = (loaded) => {
    apply(loaded);
    window.dispatchEvent(new Event('moonloom-settings'));
  };
  first.then(done).catch(async () => {
    for (const wait of [3000, 8000, 20000]) {
      await new Promise((resolve) => setTimeout(resolve, wait));
      try {
        return done(await catalogApi.settings(FIRST_PARTS));
      } catch {
        /* try again */
      }
    }
    return undefined;
  });
}

// "Free delivery over {freeShipping}" -> real amount (empty when free delivery is off)
export const fillTokens = (text, content = current) =>
  (text || '')
    .replace(
      /\{freeShipping\}/g,
      content.freeShippingOver > 0
        ? new Intl.NumberFormat(content.site.currency.locale).format(content.freeShippingOver)
        : '',
    )
    .replace(/\s+/g, ' ')
    .trim();
