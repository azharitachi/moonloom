// Patterns drawn over the banner's colour (theme.art). Each is a small SVG in white at low strength, so it suits any colour.
// The store page turns one into a CSS background; the settings check the name against this list.
const wrap = (body) =>
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 500' preserveAspectRatio='xMidYMid slice'>${body}</svg>`;
const lines = (count, make) => Array.from({ length: count }, (_, index) => make(index)).join('');

export const HERO_ART = {
  none: { label: 'Plain colour', svg: '' },
  waves: {
    label: 'Waves',
    svg: wrap(
      lines(
        5,
        (index) =>
          `<path d='M0 ${300 + index * 36} C 200 ${240 + index * 36} 400 ${360 + index * 36} 600 ${300 + index * 36} S 1000 ${240 + index * 36} 1200 ${300 + index * 36}' fill='none' stroke='white' stroke-opacity='${0.07 + index * 0.025}' stroke-width='2'/>`,
      ),
    ),
  },
  rings: {
    label: 'Rings',
    svg: wrap(
      lines(
        7,
        (index) =>
          `<circle cx='980' cy='140' r='${70 + index * 62}' fill='none' stroke='white' stroke-opacity='${0.2 - index * 0.025}' stroke-width='2'/>`,
      ),
    ),
  },
  grid: {
    label: 'Grid',
    svg: wrap(
      `<defs><pattern id='g' width='48' height='48' patternUnits='userSpaceOnUse'><path d='M48 0H0V48' fill='none' stroke='white' stroke-opacity='0.09'/></pattern><linearGradient id='f' x1='0' x2='1'><stop offset='0.3' stop-color='white' stop-opacity='0'/><stop offset='1' stop-color='white'/></linearGradient><mask id='m'><rect width='1200' height='500' fill='url(#f)'/></mask></defs><rect width='1200' height='500' fill='url(#g)' mask='url(#m)'/><circle cx='900' cy='170' r='4' fill='white' fill-opacity='0.5'/><circle cx='1040' cy='300' r='4' fill='white' fill-opacity='0.4'/><path d='M900 170H1040V300' fill='none' stroke='white' stroke-opacity='0.3'/>`,
    ),
  },
  dots: {
    label: 'Dots',
    svg: wrap(
      `<defs><pattern id='d' width='28' height='28' patternUnits='userSpaceOnUse'><circle cx='3' cy='3' r='2' fill='white' fill-opacity='0.2'/></pattern><linearGradient id='f' x1='0' x2='1'><stop offset='0.35' stop-color='white' stop-opacity='0'/><stop offset='1' stop-color='white'/></linearGradient><mask id='m'><rect width='1200' height='500' fill='url(#f)'/></mask></defs><rect width='1200' height='500' fill='url(#d)' mask='url(#m)'/>`,
    ),
  },
  rays: {
    label: 'Rays',
    svg: wrap(
      lines(
        14,
        (index) =>
          `<path d='M1100 -40 L ${700 - index * 90} 560' stroke='white' stroke-opacity='${index % 2 ? 0.05 : 0.1}' stroke-width='${index % 2 ? 26 : 12}'/>`,
      ),
    ),
  },
  stripes: {
    label: 'Stripes',
    svg: wrap(
      `<defs><pattern id='s' width='36' height='36' patternUnits='userSpaceOnUse' patternTransform='rotate(35)'><rect width='10' height='36' fill='white' fill-opacity='0.06'/></pattern><linearGradient id='f' x1='0' x2='1'><stop offset='0.3' stop-color='white' stop-opacity='0'/><stop offset='1' stop-color='white'/></linearGradient><mask id='m'><rect width='1200' height='500' fill='url(#f)'/></mask></defs><rect width='1200' height='500' fill='url(#s)' mask='url(#m)'/>`,
    ),
  },
};

// A CSS value for the --hero-art variable.
export const heroArtCss = (id) =>
  HERO_ART[id]?.svg ? `url("data:image/svg+xml,${encodeURIComponent(HERO_ART[id].svg)}")` : 'none';
