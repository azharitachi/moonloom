// Picks the email colours from the store's theme.
import { mix, onColor } from '../../lib/color.js';

const RADIUS = { sharp: 6, soft: 14, round: 20 };
const SERIF_FONTS = ['serif', 'playfair', 'lora'];
const SANS = "-apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

// Everything a layout needs, derived from the store's Appearance (or the designer's own colours).
export function paletteFor(site, design) {
  const theme = design.use_theme ? site.theme : { ...site.theme, ...design.colors };
  const { primary, accent, background, text } = theme;
  const bg = mix(background, '#ffffff', 0.35);
  const hs = design.use_theme ? site.header.style : 'brand';
  const headerBg =
    hs === 'light' ? '#ffffff' : hs === 'dark' ? mix(primary, '#000000', 0.55) : primary;
  const radius = RADIUS[theme.radius] ?? 14;
  return {
    primary,
    accent,
    bg,
    ink: text,
    muted: mix(text, bg, 0.45),
    line: mix(text, bg, 0.88),
    soft: mix(primary, '#ffffff', 0.92),
    headerBg,
    headerInk: onColor(headerBg),
    heroBg: headerBg === '#ffffff' ? primary : headerBg,
    heroInk: onColor(headerBg === '#ffffff' ? primary : headerBg),
    btnBg: primary,
    btnInk: onColor(primary),
    radius,
    btnRadius:
      site.theme.button_shape === 'pill'
        ? 999
        : site.theme.button_shape === 'square'
          ? 4
          : Math.min(radius, 12),
    head: SERIF_FONTS.includes(site.theme.font) ? SERIF : SANS,
    body: SANS,
  };
}
