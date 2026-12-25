// Turns the admin's four colours + style choices into the CSS variables the whole UI uses.
import { mix, rgba, onColor } from '../../../../api/shared/lib/color.js';
import { heroArtCss } from '../../../../api/shared/lib/heroArt.js';

const RADII = {
  sharp: { '--radius': '8px', '--radius-sm': '5px', '--chip-r': '6px', '--hero-r': '10px' },
  soft: { '--radius': '16px', '--radius-sm': '12px', '--chip-r': '999px', '--hero-r': '24px' },
  round: { '--radius': '22px', '--radius-sm': '16px', '--chip-r': '999px', '--hero-r': '32px' },
};
// how wide the pages are: the page's maximum width and the space at its sides
const WIDTHS = {
  boxed: { '--page-max': '1240px', '--page-pad': '16px' },
  wide: { '--page-max': '1600px', '--page-pad': 'clamp(16px, 2.5vw, 40px)' },
  full: { '--page-max': 'none', '--page-pad': 'clamp(16px, 2.5vw, 48px)' },
};
const SYSTEM = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";
const font = (label, body, head, google) => ({
  label,
  '--font-body': body,
  '--font-head': head,
  google,
});
const callback = (name, fallback) => `'${name}', ${fallback}`;
// google: family spec loaded from fonts.googleapis.com (only these whitelisted families are ever requested)
export const FONTS = {
  system: font('Clean (system)', SYSTEM, SYSTEM),
  serif: font('Classic serif headings', SYSTEM, SERIF),
  rounded: font(
    'Friendly rounded',
    `ui-rounded, 'SF Pro Rounded', ${SYSTEM}`,
    `ui-rounded, 'SF Pro Rounded', ${SYSTEM}`,
  ),
  tech: font(
    'Techy monospace headings',
    SYSTEM,
    "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
  ),
  inter: font(
    'Inter (modern UI)',
    callback('Inter', SYSTEM),
    callback('Inter', SYSTEM),
    'Inter:wght@400;500;600;700;800',
  ),
  poppins: font(
    'Poppins (geometric, friendly)',
    callback('Poppins', SYSTEM),
    callback('Poppins', SYSTEM),
    'Poppins:wght@400;500;600;700',
  ),
  dmsans: font(
    'DM Sans (clean, neutral)',
    callback('DM Sans', SYSTEM),
    callback('DM Sans', SYSTEM),
    'DM+Sans:wght@400;500;600;700',
  ),
  montserrat: font(
    'Montserrat (bold, urban)',
    callback('Montserrat', SYSTEM),
    callback('Montserrat', SYSTEM),
    'Montserrat:wght@400;500;600;700;800',
  ),
  playfair: font(
    'Playfair Display (elegant)',
    SYSTEM,
    callback('Playfair Display', SERIF),
    'Playfair+Display:wght@500;600;700',
  ),
  lora: font('Lora (warm serif)', SYSTEM, callback('Lora', SERIF), 'Lora:wght@500;600;700'),
  spacegrotesk: font(
    'Space Grotesk (techy)',
    SYSTEM,
    callback('Space Grotesk', SYSTEM),
    'Space+Grotesk:wght@500;600;700',
  ),
  nunito: font(
    'Nunito (soft, playful)',
    callback('Nunito', SYSTEM),
    callback('Nunito', SYSTEM),
    'Nunito:wght@400;600;700;800',
  ),
  oswald: font(
    'Oswald (bold condensed headings)',
    SYSTEM,
    callback('Oswald', SYSTEM),
    'Oswald:wght@500;600;700',
  ),
};

// The dark version of the store's own colours: its background turned very dark (same hue), its text colour taken from the old
// background, its brand colours lightened so they still stand out. A store whose background is already dark is left as it is.
function darkVars(theme) {
  const { primary, accent, background } = theme;
  if (onColor(background) === '#ffffff') return {};
  const bg = mix(background, '#000000', 0.9);
  const ink = background;
  const light = mix(primary, '#ffffff', 0.35);
  return {
    '--bg': bg,
    '--surface': mix(bg, '#ffffff', 0.07),
    '--ink': ink,
    '--ink-2': mix(ink, bg, 0.25),
    '--muted': mix(ink, bg, 0.5),
    '--line': mix(ink, bg, 0.86),
    '--track': mix(ink, bg, 0.92),
    '--primary': light,
    '--primary-2': mix(light, '#000000', 0.2),
    '--primary-soft': mix(primary, bg, 0.72),
    '--accent': mix(accent, '#ffffff', 0.2),
    '--accent-soft': mix(accent, bg, 0.78),
  };
}

function themeVars(theme) {
  const dark = document.documentElement.dataset.mode === 'dark';
  return {
    ...lightVars(theme),
    ...(dark ? darkVars(theme) : {}),
  };
}

function lightVars(theme) {
  const { primary: item, accent: value, background: bg, text: ink } = theme;
  // A store whose own background is dark: the soft tints and panels are made from that background, not from white.
  const darkBg = onColor(bg) === '#ffffff';
  return {
    '--primary': item,
    '--primary-2': mix(item, '#000000', 0.25),
    '--primary-soft': darkBg ? mix(item, bg, 0.72) : mix(item, '#ffffff', 0.9),
    '--accent': value,
    '--accent-soft': darkBg ? mix(value, bg, 0.78) : mix(value, '#ffffff', 0.88),
    ...(darkBg ? { '--surface': mix(bg, '#ffffff', 0.07) } : {}),
    '--bg': bg,
    '--ink': ink,
    '--ink-2': mix(ink, bg, 0.3),
    '--muted': mix(ink, bg, 0.5),
    '--line': mix(ink, bg, 0.88),
    '--track': mix(ink, bg, 0.94),
    '--hero-a': mix(item, '#000000', 0.5),
    '--hero-b': item,
    '--hero-glow': rgba(value, 0.45),
    '--hero-kicker': mix(value, '#ffffff', 0.6),
    '--hero-art': heroArtCss(theme.art),
    ...(RADII[theme.radius] || RADII.soft),
    ...(WIDTHS[theme.width] || WIDTHS.boxed),
    ...Object.fromEntries(
      Object.entries(FONTS[theme.font] || FONTS.system).filter(([key]) => key.startsWith('--')),
    ),
    '--btn-r':
      theme.button_shape === 'pill'
        ? '999px'
        : theme.button_shape === 'square'
          ? '4px'
          : (RADII[theme.radius] || RADII.soft)['--radius-sm'],
  };
}

const FP_KEYS = ['--fp-bg', '--fp-ink', '--fp-muted', '--fp-line', '--fp-accent', '--fp-soft'];

// Colours of the filter panel (sidebar, top bar pop-ups and the phone sheet). {} = follow the theme.
function filterPanelVars(config) {
  const { scheme, colors } = config.filter_ui;
  const { theme } = config;
  const pick = {
    light: { bg: '#ffffff', ink: '#1d1d1f', accent: theme.primary },
    tint: { bg: mix(theme.primary, '#ffffff', 0.92), ink: theme.text, accent: theme.primary },
    dark: {
      bg: mix(theme.primary, '#000000', 0.8),
      ink: '#f5f2f8',
      accent: mix(theme.accent, '#ffffff', 0.15),
    },
    custom: { bg: colors.bg, ink: colors.text, accent: colors.accent },
  }[scheme];
  if (!pick) return {};
  return {
    '--fp-bg': pick.bg,
    '--fp-ink': pick.ink,
    '--fp-muted': mix(pick.ink, pick.bg, 0.45),
    '--fp-line': mix(pick.ink, pick.bg, 0.85),
    '--fp-accent': pick.accent,
    '--fp-soft': mix(pick.accent, pick.bg, 0.86),
  };
}

let adminMode = false;
// the look is drawn again when the shopper switches between light and dark
if (typeof window !== 'undefined')
  window.addEventListener('moonloom:mode', () => lastConfig && applyTheme(lastConfig));
let lastConfig = null;
const DATA_KEYS = ['header', 'card', 'ratio', 'filters', 'footer', 'fpanel'];

// What was set on each element last time. The dark look sets a few variables (--surface) that the light look leaves to the
// stylesheet, so when the mode changes the ones that are no longer wanted must be taken off, or the old look stays behind.
const applied = new WeakMap();

export function applyTheme(config, el = document.documentElement) {
  lastConfig = config;
  if (adminMode && el === document.documentElement) return; // the admin panel keeps its own fixed look
  const vars = themeVars(config.theme);
  for (const key of applied.get(el) || []) if (!(key in vars)) el.style.removeProperty(key);
  for (const [key, value] of Object.entries(vars)) el.style.setProperty(key, value);
  applied.set(el, new Set(Object.keys(vars)));
  const fp = filterPanelVars(config);
  FP_KEYS.forEach((fpKey) =>
    fp[fpKey] ? el.style.setProperty(fpKey, fp[fpKey]) : el.style.removeProperty(fpKey),
  );
  el.dataset.fpanel = Object.keys(fp).length ? config.filter_ui.scheme : '';
  loadFont(config.theme.font);
  // layout switches read by CSS: [data-header], [data-card], [data-filters]...
  const { dataset } = el;
  dataset.header = `${config.header.layout} ${config.header.style}`;
  dataset.width = config.theme.width || 'boxed';
  dataset.card = config.cards.style;
  dataset.ratio = config.cards.ratio;
  dataset.filters = `${config.filter_ui.style} ${config.filter_ui.density}`;
  dataset.footer = config.footer.style;
}

// The admin panel is not part of the storefront look: while it is open, every storefront variable is
// removed from <html> so the fixed admin tokens (styles/admin-theme.css) apply, portals included.
export function enterAdmin() {
  const el = document.documentElement;
  adminMode = true;
  const names = [
    ...Object.keys(
      themeVars(
        lastConfig?.theme || {
          primary: '#000000',
          accent: '#000000',
          background: '#ffffff',
          text: '#000000',
        },
      ),
    ),
    ...FP_KEYS,
    '--btn-r',
    '--surface',
  ];
  names.forEach((name) => el.style.removeProperty(name));
  DATA_KEYS.forEach((dataKey) => delete el.dataset[dataKey]);
  el.dataset.area = 'admin';
}

export function leaveAdmin() {
  const el = document.documentElement;
  adminMode = false;
  delete el.dataset.area;
  if (lastConfig) applyTheme(lastConfig);
}

// The shopper's account area wears the admin's layout and sizes but keeps the store's own colours and fonts: nothing is removed
// from <html>, only the area marker is set (data-look="store" tells admin-theme.css which colours to keep).
export function enterAccount() {
  const el = document.documentElement;
  el.dataset.area = 'admin';
  el.dataset.look = 'store';
}

export function leaveAccount() {
  const el = document.documentElement;
  delete el.dataset.area;
  delete el.dataset.look;
}

const loaded = new Set();
function loadFont(id) {
  const spec = FONTS[id]?.google;
  if (!spec || loaded.has(spec) || typeof document === 'undefined') return;
  loaded.add(spec);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  document.head.appendChild(link);
}

// Browser tab: title + a favicon drawn from the brand mark and primary colour.
export function applyBranding(config) {
  const { brand, theme } = config;
  document.title = brand.tagline ? `${brand.name} — ${brand.tagline}` : brand.name;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><rect width='64' height='64' rx='14' fill='${theme.primary}'/><text x='32' y='43' font-size='34' text-anchor='middle' fill='white' font-family='sans-serif'>${brand.mark.replace(/[<>&]/g, '')}</text></svg>`;
  let link = document.querySelector("link[rel='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
