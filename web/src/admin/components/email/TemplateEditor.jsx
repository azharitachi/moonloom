import Field from '../../../shared/components/ui/Field.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import Section from '../appearance/Section.jsx';
import Counter from '../../../shared/components/ui/Counter.jsx';

export default function TemplateEditor({ cfg, set, meta, placeholders, current, setCurrent }) {
  const template = cfg.templates[current];
  const up = (key) => (event) => set(['templates', current, key], event.target.value);
  return (
    <>
      <div className="em-templates" role="tablist">
        {Object.entries(meta).map(([key, value]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={key === current}
            className={`${key === current ? 'on' : ''} ${cfg.templates[key].enabled ? '' : 'off'}`}
            onClick={() => setCurrent(key)}
          >
            {value.label}
          </button>
        ))}
      </div>
      <Section title={meta[current].label} hint={`Sent when: ${meta[current].when}.`}>
        <div className="asec-row">
          <span>
            <b>Send this email</b>
            <small>Turn off to stop sending just this one.</small>
          </span>
          <Switch
            label="Send this email"
            checked={template.enabled}
            onChange={(value) => set(['templates', current, 'enabled'], value)}
          />
        </div>
        <Field
          label="Subject"
          maxLength={200}
          hint="The email’s title in the inbox. You can use the placeholders shown below."
          example="Your order {{order_number}} is confirmed"
          value={template.subject}
          onChange={up('subject')}
        />
        <Field
          label="Heading"
          maxLength={120}
          hint="The large heading inside the email."
          example="Thanks for your order"
          value={template.heading}
          onChange={up('heading')}
        />
        <Field label="Message" hint="Leave a blank line for a new paragraph.">
          <textarea rows={6} maxLength={3000} value={template.body} onChange={up('body')} />
          <Counter value={template.body} max={3000} />
        </Field>
        {meta[current].order && (
          <div className="asec-row">
            <span>
              <b>Show order summary</b>
              <small>Items, totals and delivery address</small>
            </span>
            <Switch
              label="Show order summary"
              checked={template.show_order}
              onChange={(value) => set(['templates', current, 'show_order'], value)}
            />
          </div>
        )}
        <Field
          label="Button text"
          maxLength={40}
          optional
          hint="Leave empty to send the email without a button."
          example="Track your order"
          value={template.button_text}
          onChange={up('button_text')}
        />
        <Field
          label="Button link"
          maxLength={300}
          value={template.button_link}
          hint="/shop, /account or a full https:// address"
          onChange={up('button_link')}
        />
        <p className="muted em-ph">
          Insert details with:{' '}
          {placeholders.map((placeholder) => (
            <code key={placeholder}>{`{{${placeholder}}}`}</code>
          ))}
        </p>
      </Section>
    </>
  );
}
