// Light or dark look. The shopper or staff member chooses; with no choice the device decides ("system").
// The result is <html data-mode="light|dark">, which the stylesheets and lib/theme.js read. Remembered per browser.
const KEY = 'ml_mode';
const query = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export function modePreference() {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export const resolvedMode = (preference = modePreference()) =>
  preference === 'system' ? (query()?.matches ? 'dark' : 'light') : preference;

export function applyMode() {
  const mode = resolvedMode();
  const el = document.documentElement;
  if (el.dataset.mode === mode) return mode;
  el.dataset.mode = mode;
  el.style.colorScheme = mode; // scrollbars and form controls follow
  window.dispatchEvent(new CustomEvent('moonloom:mode', { detail: mode }));
  return mode;
}

export function setModePreference(preference) {
  try {
    if (preference === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, preference);
  } catch {
    /* not remembered in private mode */
  }
  return applyMode();
}

// call once at start: sets the mode and follows the device while the choice is "system"
export function startMode() {
  applyMode();
  query()?.addEventListener?.('change', () => modePreference() === 'system' && applyMode());
}
