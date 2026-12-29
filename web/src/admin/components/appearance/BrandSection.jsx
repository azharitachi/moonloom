import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import ImageField from './ImageField.jsx';
import Section from './Section.jsx';

export default function BrandSection({ cfg, set, fold }) {
  const { brand } = cfg;
  return (
    <Section {...fold} title="Brand">
      <Field
        label="Store name"
        hint="Shown in the header, footer, browser tab and emails."
        example="Moonloom"
        value={brand.name}
        maxLength={40}
        onChange={(event) => set(['brand', 'name'], event.target.value)}
      />
      <Field
        label="Tagline"
        value={brand.tagline}
        maxLength={80}
        placeholder="e.g. Electronics & Gadgets"
        onChange={(event) => set(['brand', 'tagline'], event.target.value)}
        hint="Shown in the browser tab and footer"
      />
      <ImageField
        label="Logo (optional)"
        value={brand.logo_url}
        onChange={(value) => set(['brand', 'logo_url'], value)}
        hint="Wide logos work best. Without one, the symbol and name are used."
      />
      <Field
        label="Symbol"
        value={brand.mark}
        maxLength={4}
        onChange={(event) => set(['brand', 'mark'], event.target.value)}
        hint="A short symbol or emoji next to the name, also used as the tab icon (e.g. ⚡ ☾ ✿)"
      />
      {brand.logo_url && (
        <div className="asec-row">
          <span>
            <b>Show name next to logo</b>
            <small>Turn off if your logo already contains the name.</small>
          </span>
          <Switch
            label="Show name"
            checked={brand.show_name}
            onChange={(value) => set(['brand', 'show_name'], value)}
          />
        </div>
      )}
    </Section>
  );
}
