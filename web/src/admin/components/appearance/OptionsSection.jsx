import { useState } from 'react';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Section from './Section.jsx';

// Size and Colour are always there (they can be renamed, never removed). Everything else is added here: Material, Style, Pack size…
export default function OptionsSection({ cfg, set, fold }) {
  const confirm = useConfirm();
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const extra = cfg.options.extra || [];
  const names = [cfg.options.option1, cfg.options.option2, ...extra.map((item) => item.label)].map(
    (item) => item.trim().toLowerCase(),
  );

  const add = () => {
    const label = draft.trim();
    if (!label) {
      setProblem('Type a name first, for example Material.');
      return;
    }
    if (names.includes(label.toLowerCase())) {
      setProblem(`You already have an option called “${label}”.`);
      return;
    }
    set(['options', 'extra'], [...extra, { key: '', label }]);
    setDraft('');
    setProblem('');
  };
  const rename = (index, label) =>
    set(
      ['options', 'extra'],
      extra.map((item, position) => (position === index ? { ...item, label } : item)),
    );
  const remove = async (index) => {
    const error = extra[index];
    const ok = await confirm({
      title: `Remove “${error.label}”?`,
      text: `Once you save, ${error.label} disappears from the product form and the shop filters, and its values are cleared from your products. Past orders keep what the customer bought.`,
      confirmLabel: 'Remove option',
      danger: true,
    });
    if (ok)
      set(
        ['options', 'extra'],
        extra.filter((_, position) => position !== index),
      );
  };

  return (
    <Section
      {...fold}
      title="Product options"
      hint="The choices a buyer makes on a product. Every store has Size and Colour; add as many more as you need, like Material, Style or Pack size."
    >
      <div className="opt-list">
        <div className="opt-row opt-std">
          <Field
            label="First option"
            maxLength={20}
            value={cfg.options.option1}
            onChange={(event) => set(['options', 'option1'], event.target.value)}
            hint="Standard. Rename it for your store (Size, Storage, Age…)."
          />
          <span className="opt-lock" title="Standard options can be renamed but not removed">
            <Icon name="lock" /> Standard
          </span>
        </div>
        <div className="opt-row opt-std">
          <Field
            label="Second option (shown with colour swatches)"
            maxLength={20}
            value={cfg.options.option2}
            onChange={(event) => set(['options', 'option2'], event.target.value)}
            hint="Standard. If it is colour, shoppers see colour dots."
          />
          <span className="opt-lock" title="Standard options can be renamed but not removed">
            <Icon name="lock" /> Standard
          </span>
        </div>
        {extra.map((event, index) => (
          <div className="opt-row" key={event.key || `new-${index}`} data-testid="extra-option">
            <Field
              label={`Option ${index + 3}`}
              maxLength={20}
              value={event.label}
              onChange={(ev) => rename(index, ev.target.value)}
              hint={event.key ? undefined : 'New. Saved with the button below.'}
            />
            <button
              type="button"
              className="icon-btn"
              onClick={() => remove(index)}
              aria-label={`Remove ${event.label}`}
              title={`Remove ${event.label}`}
            >
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>

      <form
        className="opt-add"
        onSubmit={(ev) => {
          ev.preventDefault();
          add();
        }}
      >
        <Field
          label="Add another option"
          maxLength={20}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setProblem('');
          }}
          example="Material, Style, Pack size"
          error={problem}
        />
        <Button type="submit" variant="soft" data-add-option>
          <Icon name="plus" /> Add option
        </Button>
      </form>
      <p className="muted">
        Each option also becomes a filter in Admin → Filters, and a column in the Excel import. Pick
        the values you offer when you edit a product.
      </p>
    </Section>
  );
}
