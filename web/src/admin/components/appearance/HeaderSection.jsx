import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from './Section.jsx';

export default function HeaderSection({ cfg, set, fold }) {
  const { header, nav } = cfg;
  return (
    <Section
      {...fold}
      title="Header & menu"
      hint="The top bar of every page. Phones always use the slide-out menu."
    >
      <div>
        <span className="field-label">Logo position</span>
        <Segmented
          value={header.layout}
          onChange={(value) => set(['header', 'layout'], value)}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'centered', label: 'Centered, menu below' },
          ]}
        />
      </div>
      <div>
        <span className="field-label">Header colour</span>
        <Segmented
          value={header.style}
          onChange={(value) => set(['header', 'style'], value)}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'brand', label: 'Brand colour' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </div>
      <div>
        <span className="field-label">Categories shown in the menu bar</span>
        <Segmented
          value={String(nav.max_inline)}
          onChange={(value) => set(['nav', 'max_inline'], Number(value))}
          options={[3, 4, 5, 6, 7, 8].map((item) => ({ value: String(item), label: String(item) }))}
        />
        <p className="field-hint">
          Extra categories go under a “More” dropdown, so the bar never gets crowded.
        </p>
      </div>
      <div>
        <span className="field-label">Bottom bar on phones</span>
        <Segmented
          value={nav.bottom_bar || 'bar'}
          onChange={(value) => set(['nav', 'bottom_bar'], value)}
          options={[
            { value: 'bar', label: 'Bar' },
            { value: 'floating', label: 'Floating' },
            { value: 'off', label: 'Off' },
          ]}
        />
        <p className="field-hint">
          Home, Shop, Cart and Account at the bottom of the screen. Floating is a rounded bar that
          hovers above the page.
        </p>
      </div>
      <div className="asec-row">
        <span>
          <b>“New” link</b>
          <small>Adds a menu link to your newest products.</small>
        </span>
        <Switch
          label="Show new link"
          checked={nav.show_new}
          onChange={(value) => set(['nav', 'show_new'], value)}
        />
      </div>
      {nav.show_new && (
        <Field
          label="New link text"
          hint="The word shown in the menu for new arrivals."
          example="New In"
          value={nav.new_label}
          maxLength={20}
          onChange={(event) => set(['nav', 'new_label'], event.target.value)}
        />
      )}
      <div className="asec-row">
        <span>
          <b>“Sale” link</b>
          <small>Adds a menu link to discounted products.</small>
        </span>
        <Switch
          label="Show sale link"
          checked={nav.show_sale}
          onChange={(value) => set(['nav', 'show_sale'], value)}
        />
      </div>
      {nav.show_sale && (
        <Field
          label="Sale link text"
          hint="The word shown in the menu for discounted items."
          example="Sale"
          value={nav.sale_label}
          maxLength={20}
          onChange={(event) => set(['nav', 'sale_label'], event.target.value)}
        />
      )}
    </Section>
  );
}
