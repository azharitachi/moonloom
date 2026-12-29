import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Section from './Section.jsx';

export default function FooterSection({ cfg, set, fold }) {
  const { footer } = cfg;
  const { links } = footer;
  const saveLinks = (number) => set(['footer', 'links'], number);
  const upd = (index, patch) =>
    saveLinks(links.map((link, position) => (position === index ? { ...link, ...patch } : link)));
  return (
    <Section
      {...fold}
      title="Footer & contact"
      hint="Shown in the footer and on the Contact us page."
    >
      <div>
        <span className="field-label">Footer colour</span>
        <Segmented
          value={footer.style}
          onChange={(value) => set(['footer', 'style'], value)}
          options={[
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
        />
      </div>
      <Field
        label="About text"
        value={footer.about}
        maxLength={200}
        onChange={(event) => set(['footer', 'about'], event.target.value)}
        hint="Defaults to the tagline"
      />
      <div className="row-2">
        <Field
          label="Phone"
          maxLength={30}
          hint="Shown in the footer so customers can call you."
          example="+92 300 1234567"
          value={footer.phone}
          phone
          onChange={(event) => set(['footer', 'phone'], event.target.value)}
        />
        <Field
          label="Email"
          maxLength={80}
          hint="Shown in the footer for customer enquiries."
          example="hello@yourstore.com"
          value={footer.email}
          inputMode="email"
          onChange={(event) => set(['footer', 'email'], event.target.value)}
        />
      </div>
      <Field
        label="Address"
        hint="Your shop or office address, shown in the footer."
        example="12 Mall Road, Lahore"
        value={footer.address}
        maxLength={120}
        onChange={(event) => set(['footer', 'address'], event.target.value)}
      />
      <Field
        label="Opening hours"
        hint="When customers can reach you."
        value={footer.hours}
        maxLength={80}
        placeholder="Mon–Sat, 10am–8pm"
        onChange={(event) => set(['footer', 'hours'], event.target.value)}
      />
      <div className="stack" style={{ gap: 8 }}>
        <span className="field-label">Extra links (Returns, Warranty, Instagram …)</span>
        {links.map((link, index) => (
          <div className="vrow" key={index}>
            <input
              value={link.label}
              maxLength={30}
              placeholder="Label"
              aria-label="Label"
              onChange={(event) => upd(index, { label: event.target.value })}
            />
            <input
              value={link.url}
              maxLength={300}
              placeholder="/shop or https://…"
              aria-label="Link"
              onChange={(event) => upd(index, { url: event.target.value })}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => saveLinks(links.filter((_, position) => position !== index))}
              aria-label="Remove link"
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
        {links.length < 6 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => saveLinks([...links, { label: '', url: '/' }])}
          >
            <Icon name="plus" /> Add link
          </Button>
        )}
      </div>
    </Section>
  );
}
