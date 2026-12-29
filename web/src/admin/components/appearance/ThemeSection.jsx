import { PALETTES } from '../../lib/palettes.js';
import { FONTS } from '../../../shared/lib/theme.js';
import { HERO_ART } from '../../../../../api/shared/lib/heroArt.js';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Section from './Section.jsx';

const COLORS = [
  ['primary', 'Main colour', 'Buttons, links, header accents'],
  ['accent', 'Accent colour', 'Sale tags and highlight buttons'],
  ['background', 'Page background', ''],
  ['text', 'Text colour', ''],
];
const KEYS = ['primary', 'accent', 'background', 'text'];

export default function ThemeSection({ cfg, set, fold }) {
  const { theme } = cfg;
  const apply = (item) => KEYS.forEach((key) => set(['theme', key], item[key]));
  return (
    <Section {...fold} title="Colours & style">
      <div>
        <span className="field-label">Colour schemes</span>
        <div className="palettes">
          {PALETTES.map((palette) => (
            <button
              type="button"
              key={palette.name}
              className="palette"
              onClick={() => apply(palette)}
              aria-pressed={KEYS.every((key) => theme[key].toLowerCase() === palette[key])}
            >
              <span className="palette-dots">
                <i style={{ background: palette.primary }} />
                <i style={{ background: palette.accent }} />
                <i style={{ background: palette.background }} />
              </span>
              <span>{palette.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="field-label">Corners</span>
        <Segmented
          value={theme.radius}
          onChange={(value) => set(['theme', 'radius'], value)}
          options={[
            { value: 'sharp', label: 'Sharp' },
            { value: 'soft', label: 'Soft' },
            { value: 'round', label: 'Round' },
          ]}
        />
      </div>
      <div>
        <span className="field-label">Font style</span>
        <Select
          label="Font style"
          value={theme.font}
          onChange={(value) => set(['theme', 'font'], value)}
          options={Object.entries(FONTS).map(([value, other]) => ({ value, label: other.label }))}
        />
      </div>
    </Section>
  );
}

// The less common choices: exact colours, page width, button shape and banner pattern.
export function ThemeMore({ cfg, set, fold }) {
  const { theme } = cfg;
  return (
    <Section
      {...fold}
      title="Custom colours & layout"
      hint="Pick exact colours, and choose how wide pages are, the button shape and the banner pattern."
    >
      <div className="color-grid">
        {COLORS.map(([key, label, hint]) => (
          <label className="colorfield" key={key}>
            <input
              type="color"
              value={theme[key]}
              onChange={(event) => set(['theme', key], event.target.value)}
            />
            <span>
              <strong>{label}</strong>
              <br />
              <span className="muted">{hint || theme[key]}</span>
            </span>
          </label>
        ))}
      </div>
      <div>
        <span className="field-label">Content width</span>
        <Segmented
          value={theme.width || 'boxed'}
          onChange={(value) => set(['theme', 'width'], value)}
          options={[
            { value: 'boxed', label: 'Centred' },
            { value: 'wide', label: 'Wide' },
            { value: 'full', label: 'Full width' },
          ]}
        />
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 12 }}>
          Centred keeps pages in the middle. Wide and Full width use more of the screen and show
          more products per row.
        </p>
      </div>
      <div>
        <span className="field-label">Buttons</span>
        <Segmented
          value={theme.button_shape}
          onChange={(value) => set(['theme', 'button_shape'], value)}
          options={[
            { value: 'auto', label: 'Match corners' },
            { value: 'pill', label: 'Pill' },
            { value: 'square', label: 'Square' },
          ]}
        />
      </div>
      <div>
        <span className="field-label">Banner pattern</span>
        <Select
          label="Banner pattern"
          value={theme.art || 'none'}
          onChange={(value) => set(['theme', 'art'], value)}
          options={Object.entries(HERO_ART).map(([value, other]) => ({
            value,
            label: other.label,
          }))}
        />
      </div>
    </Section>
  );
}
