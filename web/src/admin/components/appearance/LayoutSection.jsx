import Section from './Section.jsx';

// Tiny wireframes so the choice is visual. Shapes use currentColor / theme vars.
const PRIMARY = 'var(--primary)';
const LINE = 'var(--line)';
const WIRES = {
  classic: (
    <svg viewBox="0 0 120 80">
      <rect x="6" y="6" width="108" height="30" rx="5" fill={PRIMARY} />
      <g fill={LINE}>
        <circle cx="20" cy="48" r="7" />
        <circle cx="42" cy="48" r="7" />
        <circle cx="64" cy="48" r="7" />
        <circle cx="86" cy="48" r="7" />
      </g>
      <g fill={LINE}>
        <rect x="6" y="62" width="24" height="14" rx="3" />
        <rect x="34" y="62" width="24" height="14" rx="3" />
        <rect x="62" y="62" width="24" height="14" rx="3" />
        <rect x="90" y="62" width="24" height="14" rx="3" />
      </g>
    </svg>
  ),
  split: (
    <svg viewBox="0 0 120 80">
      <rect x="6" y="6" width="108" height="34" rx="5" fill={LINE} />
      <rect x="64" y="6" width="50" height="34" rx="5" fill={PRIMARY} />
      <rect x="12" y="14" width="36" height="5" rx="2" fill={PRIMARY} />
      <rect x="12" y="24" width="28" height="4" rx="2" fill="var(--muted)" />
      <g fill={LINE}>
        <rect x="6" y="48" width="24" height="28" rx="3" />
        <rect x="34" y="48" width="24" height="28" rx="3" />
        <rect x="62" y="48" width="24" height="28" rx="3" />
        <rect x="90" y="48" width="24" height="28" rx="3" />
      </g>
    </svg>
  ),
  tiles: (
    <svg viewBox="0 0 120 80">
      <rect x="6" y="6" width="108" height="18" rx="5" fill={PRIMARY} />
      <g fill={PRIMARY} opacity="0.35">
        <rect x="6" y="30" width="52" height="20" rx="4" />
        <rect x="62" y="30" width="52" height="20" rx="4" />
        <rect x="6" y="54" width="52" height="20" rx="4" />
        <rect x="62" y="54" width="52" height="20" rx="4" />
      </g>
    </svg>
  ),
  grid: (
    <svg viewBox="0 0 120 80">
      <rect x="6" y="6" width="108" height="10" rx="3" fill={LINE} />
      <g fill={LINE}>
        <rect x="6" y="22" width="24" height="24" rx="3" />
        <rect x="34" y="22" width="24" height="24" rx="3" />
        <rect x="62" y="22" width="24" height="24" rx="3" />
        <rect x="90" y="22" width="24" height="24" rx="3" />
        <rect x="6" y="50" width="24" height="24" rx="3" />
        <rect x="34" y="50" width="24" height="24" rx="3" />
        <rect x="62" y="50" width="24" height="24" rx="3" />
        <rect x="90" y="50" width="24" height="24" rx="3" />
      </g>
    </svg>
  ),
};
WIRES.focus = (
  <svg viewBox="0 0 120 80">
    <rect x="6" y="6" width="108" height="42" rx="5" fill={LINE} />
    <rect x="68" y="6" width="46" height="42" rx="5" fill={PRIMARY} />
    <rect x="74" y="36" width="34" height="8" rx="2" fill="var(--surface)" />
    <rect x="12" y="16" width="38" height="5" rx="2" fill={PRIMARY} />
    <rect x="12" y="26" width="28" height="4" rx="2" fill="var(--muted)" />
    <g fill={LINE}>
      <rect x="6" y="56" width="24" height="20" rx="3" />
      <rect x="34" y="56" width="24" height="20" rx="3" />
      <rect x="62" y="56" width="24" height="20" rx="3" />
      <rect x="90" y="56" width="24" height="20" rx="3" />
    </g>
  </svg>
);
WIRES.sidebar = (
  <svg viewBox="0 0 120 80">
    <rect x="6" y="6" width="26" height="68" rx="4" fill={LINE} />
    <g fill="var(--muted)">
      <rect x="10" y="12" width="18" height="3" rx="1.5" />
      <rect x="10" y="20" width="14" height="3" rx="1.5" />
      <rect x="10" y="28" width="17" height="3" rx="1.5" />
      <rect x="10" y="36" width="12" height="3" rx="1.5" />
    </g>
    <rect x="38" y="6" width="76" height="14" rx="4" fill={PRIMARY} />
    <g fill={LINE}>
      <rect x="38" y="26" width="17" height="22" rx="3" />
      <rect x="59" y="26" width="17" height="22" rx="3" />
      <rect x="80" y="26" width="17" height="22" rx="3" />
      <rect x="38" y="52" width="17" height="22" rx="3" />
      <rect x="59" y="52" width="17" height="22" rx="3" />
      <rect x="80" y="52" width="17" height="22" rx="3" />
    </g>
  </svg>
);
WIRES.lookbook = (
  <svg viewBox="0 0 120 80">
    <rect x="6" y="6" width="108" height="46" fill={PRIMARY} />
    <rect x="12" y="38" width="40" height="5" rx="2" fill="var(--surface)" />
    <g fill={LINE}>
      <rect x="6" y="56" width="25" height="18" />
      <rect x="34" y="56" width="25" height="18" />
      <rect x="62" y="56" width="25" height="18" />
      <rect x="90" y="56" width="24" height="18" />
    </g>
  </svg>
);
const OPTIONS = [
  ['classic', 'Classic', 'Big banner, round category shortcuts, swipeable product rows.'],
  ['split', 'Split banner', 'Text beside a large image. Great for a hero product photo.'],
  ['tiles', 'Category tiles', 'Compact banner, then big image tiles for each category.'],
  ['grid', 'Product grid', 'Slim intro, then products in an easy-to-scan grid.'],
  [
    'focus',
    'One hero product',
    'Words beside one product you choose. Best for a shop built around a single item.',
  ],
  [
    'sidebar',
    'Category sidebar',
    'A category list on the left on wide screens, like a marketplace.',
  ],
  [
    'lookbook',
    'Lookbook',
    'A tall picture, big category photos and lots of space. Fashion and decor.',
  ],
];

export default function LayoutSection({ cfg, set, fold }) {
  return (
    <Section
      {...fold}
      title="Home page style"
      hint="The overall look of the home page. Your rows and banner text below are kept."
    >
      <div className="layouts">
        {OPTIONS.map(([value, label, text]) => (
          <button
            type="button"
            key={value}
            className="layout-opt"
            aria-pressed={cfg.layout === value}
            onClick={() => set(['layout'], value)}
          >
            {WIRES[value]}
            <strong>{label}</strong>
            <span className="muted">{text}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}
