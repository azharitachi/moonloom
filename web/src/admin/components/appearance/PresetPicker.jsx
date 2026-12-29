import { mix } from '../../../../../api/shared/lib/color.js';
import Section from './Section.jsx';

export default function PresetPicker({ presets, onPick, fold }) {
  return (
    <Section
      {...fold}
      title="Start from a template"
      hint="Pick the closest type of store, then adjust everything below. Nothing is saved until you press Save."
    >
      <div className="presets">
        {presets.map((preset) => (
          <button type="button" key={preset.id} className="preset" onClick={() => onPick(preset)}>
            <span
              className="preset-swatch"
              style={{
                background: `linear-gradient(135deg, ${mix(preset.config.theme.primary, '#000000', 0.4)}, ${preset.config.theme.primary} 60%, ${preset.config.theme.accent})`,
              }}
            >
              <span>{preset.config.brand.mark}</span>
            </span>
            <strong>{preset.name}</strong>
            <span className="muted">{preset.description}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}
