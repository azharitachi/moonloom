import { useState } from 'react';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import ValueEditor from './ValueEditor.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import { DISPLAYS } from '../../../../api/admin/lib/filterDisplays.js';

const DISPLAY_LABELS = {
  chips: 'Chips',
  list: 'List',
  swatches: 'Swatches',
  range: 'Price ranges',
};
const EDITABLE_VALUES = ['custom', 'option'];
const NOTES = {
  category: 'Options come from your Categories automatically.',
  size: 'Options come from sizes in stock on your products.',
  color: 'Options come from colors in stock. Swatch colours are set below.',
  price: 'Ranges are calculated from your current prices.',
  option:
    'A product option. Rename or remove it under Appearance → Product options. Values you add here appear as suggestions in the product form; shoppers also see values your products use.',
};

// Create or edit one filter. Built-in filters can be renamed, restyled and hidden.
export default function FilterEditor({ filter, onSave, onDelete, onCancel }) {
  const isNew = !filter.id;
  const [form, setForm] = useState({
    ...filter,
    values: filter.values.map((value) => ({ ...value })),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));
  const displays = DISPLAYS[form.type];
  const ownsValues = EDITABLE_VALUES.includes(form.type);
  // Color filter: values are swatch colours keyed by name; admin may edit them but not add products' colors here.
  const swatchValues = form.type === 'color';

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({
        label: form.label,
        display: form.display,
        is_active: form.is_active,
        collapsed: form.collapsed,
        ...(ownsValues || swatchValues ? { values: form.values } : {}),
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="form-grid" style={{ gap: 18 }} onSubmit={submit}>
      <Field
        label="Filter name"
        maxLength={limits.filterName}
        required
        disabled={form.type === 'option'}
        value={form.label}
        onChange={(event) => set({ label: event.target.value })}
        hint="The heading shoppers see above the options."
        example="Brand, Material or Occasion"
      />
      {NOTES[form.type] && <Callout tone="info">{NOTES[form.type]}</Callout>}
      {displays.length > 1 && (
        <div>
          <span className="field-label">How the options look</span>
          <p className="field-hint" style={{ margin: '2px 0 8px' }}>
            Chips are tappable pills, a list has checkboxes (best for many options), swatches show
            colour dots.
          </p>
          <Segmented
            value={form.display}
            onChange={(display) => set({ display })}
            options={displays.map((display) => ({
              value: display,
              label: DISPLAY_LABELS[display],
            }))}
          />
        </div>
      )}
      <div className="asec-row">
        <span>
          <b>Show to shoppers</b>
          <br />
          <span className="muted">Switch off to hide it from the shop. Nothing is deleted.</span>
        </span>
        <Switch
          label="Show"
          checked={form.is_active}
          onChange={(value) => set({ is_active: value })}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Start collapsed</b>
          <br />
          <span className="muted">
            Shoppers tap the heading to open it. Good for rarely used filters.
          </span>
        </span>
        <Switch
          label="Collapsed"
          checked={form.collapsed}
          onChange={(value) => set({ collapsed: value })}
        />
      </div>
      {(ownsValues || swatchValues) && (
        <div>
          <span className="field-label">
            {swatchValues ? 'Colour swatches' : 'Options shoppers can pick'}
          </span>
          <p className="field-hint" style={{ margin: '2px 0 8px' }}>
            {swatchValues
              ? 'Pick the dot colour shown for each colour name.'
              : 'Add the choices for this filter. The order here is the order of the tie-breaker; the shop shows the most popular first.'}
          </p>
          <ValueEditor
            values={form.values}
            withSwatch={swatchValues || form.display === 'swatches'}
            onChange={(values) => set({ values })}
          />
        </div>
      )}
      <ErrorMessage message={error} />
      <div className="row">
        <Button type="button" variant="ghost" className="grow" onClick={onCancel}>
          Cancel
        </Button>
        <Button loading={busy} className="grow">
          {isNew ? 'Create filter' : 'Save'}
        </Button>
      </div>
      {!isNew && form.type === 'custom' && (
        <div className="danger-zone">
          <div>
            <b>Delete this filter</b>
            <small>Removes it and its options from every product.</small>
          </div>
          <Button type="button" variant="danger" size="sm" onClick={onDelete}>
            Delete
          </Button>
        </div>
      )}
    </form>
  );
}
