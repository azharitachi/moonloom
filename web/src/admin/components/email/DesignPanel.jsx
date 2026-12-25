import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from '../appearance/Section.jsx';

const LAYOUTS = [
  { value: 'classic', label: 'Classic' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'bold', label: 'Bold' },
  { value: 'card', label: 'Card' },
];
const COLORS = [
  ['primary', 'Main colour (header, buttons)'],
  ['accent', 'Accent'],
  ['background', 'Page background'],
  ['text', 'Text'],
];

export default function DesignPanel({ cfg, set }) {
  const { design } = cfg;
  return (
    <Section
      title="Email design"
      hint="Starts from your store's Appearance, so emails look like your site."
    >
      <div>
        <span className="field-label">Layout</span>
        <Segmented
          value={design.layout}
          onChange={(value) => set(['design', 'layout'], value)}
          options={LAYOUTS}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Follow store theme</b>
          <small>Colours, corners, button shape and logo come from Appearance</small>
        </span>
        <Switch
          label="Follow theme"
          checked={design.use_theme}
          onChange={(value) => set(['design', 'use_theme'], value)}
        />
      </div>
      {!design.use_theme && (
        <div className="em-colors">
          {COLORS.map(([key, label]) => (
            <label key={key} className="em-color">
              <input
                type="color"
                value={design.colors[key]}
                onChange={(event) => set(['design', 'colors', key], event.target.value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      )}
      <div className="asec-row">
        <span>
          <b>Show logo</b>
          <small>Uses your logo image, or the name and symbol</small>
        </span>
        <Switch
          label="Show logo"
          checked={design.show_logo}
          onChange={(value) => set(['design', 'show_logo'], value)}
        />
      </div>
      <Field
        label="Footer text"
        maxLength={300}
        optional
        hint="Small print at the bottom of every email."
        value={design.footer_text}
        placeholder="Defaults to your address and contact details"
        onChange={(event) => set(['design', 'footer_text'], event.target.value)}
      />
    </Section>
  );
}
