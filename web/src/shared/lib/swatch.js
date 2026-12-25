// The dot shown for a colour. The colour the admin picked wins; otherwise the name is read ("Ivory", "Light blue", "Dusty rose").
// '' when the name is not a colour the browser knows, so a card shows no dot instead of an empty grey circle.
const EXTRA = {
  blush: '#f4c2c2',
  champagne: '#f7e7ce',
  nude: '#e3bc9a',
  wine: '#722f37',
  mustard: '#e1ad01',
  rose: '#e8788f',
  'dusty rose': '#c9929c',
  mint: '#b5e5cf',
  cream: '#fffdd0',
  charcoal: '#36454f',
  burgundy: '#800020',
  maroon: '#800000',
  peach: '#ffcba4',
  lilac: '#c8a2c8',
  emerald: '#2e8b57',
  teal: '#008080',
  rust: '#b7410e',
  camel: '#c19a6b',
  taupe: '#8b7d73',
  offwhite: '#f5f5f0',
};

export function swatchOf(name, picked) {
  if (picked) return picked;
  const text = String(name || '')
    .trim()
    .toLowerCase();
  if (!text) return '';
  if (EXTRA[text]) return EXTRA[text];
  if (typeof CSS === 'undefined' || !CSS.supports) return '';
  const joined = text.replace(/[\s-]+/g, '');
  const last = text.split(/[\s-]+/).pop();
  for (const word of [joined, last]) {
    if (EXTRA[word]) return EXTRA[word];
    if (CSS.supports('color', word)) return word;
  }
  return '';
}

// The #rrggbb of a colour name, for saving a swatch when the admin adds colours by name. null when the name is not a colour.
export function hexOf(name) {
  const css = swatchOf(name);
  if (!css || typeof document === 'undefined') return null;
  const context = document.createElement('canvas').getContext('2d');
  context.fillStyle = css;
  return /^#[0-9a-f]{6}$/i.test(context.fillStyle) ? context.fillStyle : null;
}
