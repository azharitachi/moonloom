import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from './Section.jsx';

export default function WordingSection({ cfg, set, fold }) {
  const { nav } = cfg;
  return (
    <Section {...fold} title="Menu & wording">
      <Field
        label="Announcement bar"
        value={cfg.announcement}
        maxLength={140}
        onChange={(event) => set(['announcement'], event.target.value)}
        hint="Top strip on every page. Leave empty to hide. {freeShipping} = your free-delivery amount."
      />
      <div className="asec-row">
        <span>
          <b>“New” menu link</b>
          <small>Adds a menu link to your newest products.</small>
        </span>
        <Switch
          label="New link"
          checked={nav.show_new}
          onChange={(value) => set(['nav', 'show_new'], value)}
        />
      </div>
      {nav.show_new && (
        <Field
          label="Label"
          hint="The word shown in the menu."
          example="New In"
          value={nav.new_label}
          maxLength={20}
          onChange={(event) => set(['nav', 'new_label'], event.target.value)}
        />
      )}
      <div className="asec-row">
        <span>
          <b>“Sale” menu link</b>
          <small>Adds a menu link to discounted products.</small>
        </span>
        <Switch
          label="Sale link"
          checked={nav.show_sale}
          onChange={(value) => set(['nav', 'show_sale'], value)}
        />
      </div>
      {nav.show_sale && (
        <Field
          label="Label"
          hint="The word shown in the menu."
          example="New In"
          value={nav.sale_label}
          maxLength={20}
          placeholder="Sale, Deals, Offers"
          onChange={(event) => set(['nav', 'sale_label'], event.target.value)}
        />
      )}
      <Field
        label="Search box hint"
        hint="Grey text inside the empty search box."
        example="Search dresses, sets…"
        value={cfg.wording.search_placeholder}
        maxLength={60}
        onChange={(event) => set(['wording', 'search_placeholder'], event.target.value)}
      />
      <Field
        label="Empty cart message"
        hint="Shown when the cart has nothing in it."
        example="Your cart is empty — let’s fix that."
        value={cfg.wording.empty_cart}
        maxLength={100}
        onChange={(event) => set(['wording', 'empty_cart'], event.target.value)}
      />
    </Section>
  );
}
