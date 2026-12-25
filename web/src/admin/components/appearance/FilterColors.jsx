import { mix } from '../../../../../api/shared/lib/color.js';

const SCHEMES = [
  { id: 'theme', label: 'Follow theme' },
  { id: 'light', label: 'Light' },
  { id: 'tint', label: 'Tinted' },
  { id: 'dark', label: 'Dark' },
  { id: 'custom', label: 'Custom' },
];
const FIELDS = [
  ['bg', 'Background'],
  ['text', 'Text'],
  ['accent', 'Selected / accent'],
];

// Little preview of each colour scheme next to its name.
function swatch(id, cfg) {
  const { theme } = cfg;
  const match = {
    theme: { bg: theme.background, ink: theme.text, a: theme.primary },
    light: { bg: '#ffffff', ink: '#1d1d1f', a: theme.primary },
    tint: { bg: mix(theme.primary, '#ffffff', 0.92), ink: theme.text, a: theme.primary },
    dark: { bg: mix(theme.primary, '#000000', 0.8), ink: '#f5f2f8', a: theme.accent },
    custom: {
      bg: cfg.filter_ui.colors.bg,
      ink: cfg.filter_ui.colors.text,
      a: cfg.filter_ui.colors.accent,
    },
  }[id];
  return match;
}

export default function FilterColors({ cfg, set }) {
  const { filter_ui } = cfg;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <span className="field-label">Panel colours</span>
      <div className="fc-grid" role="radiogroup" aria-label="Filter panel colours">
        {SCHEMES.map((scheme) => {
          const currentSwatch = swatch(scheme.id, cfg);
          return (
            <button
              key={scheme.id}
              type="button"
              role="radio"
              aria-checked={filter_ui.scheme === scheme.id}
              className={`fc-opt ${filter_ui.scheme === scheme.id ? 'on' : ''}`}
              onClick={() => set(['filter_ui', 'scheme'], scheme.id)}
            >
              <span
                className="fc-sw"
                style={{
                  background: currentSwatch.bg,
                  borderColor: mix(currentSwatch.ink, currentSwatch.bg, 0.8),
                }}
              >
                <i style={{ background: currentSwatch.ink }} />
                <i style={{ background: currentSwatch.ink, width: '55%' }} />
                <b style={{ background: currentSwatch.a }} />
              </span>
              <span>{scheme.label}</span>
            </button>
          );
        })}
      </div>
      {filter_ui.scheme === 'custom' && (
        <div className="em-colors">
          {FIELDS.map(([key, label]) => (
            <label key={key} className="em-color">
              <input
                type="color"
                value={filter_ui.colors[key]}
                onChange={(event) => set(['filter_ui', 'colors', key], event.target.value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
