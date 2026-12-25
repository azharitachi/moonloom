import { useState } from 'react';
import ImageField from './appearance/ImageField.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';

const EMPTY = { name: '', image_url: '', sort_order: 0, is_active: true };

export default function CategoryForm({ initial, onSave, onCancel }) {
  const [form, setForm] = useState(initial || EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({ ...form, sort_order: Number(form.sort_order) || 0 });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="form-grid" style={{ gap: 18 }} onSubmit={submit}>
      <Field
        label="Category name"
        maxLength={limits.categoryName}
        required
        value={form.name}
        onChange={(event) => set({ name: event.target.value })}
        hint="Shown in the menu and on the shop page. Keep it short."
        example="Night Dresses"
        autoFocus
      />
      <ImageField
        label="Image"
        value={form.image_url || ''}
        onChange={(value) => set({ image_url: value })}
        hint="Upload a square photo or paste a link. It appears in the round shortcuts on the home page."
      />
      <Field
        label="Position"
        max={limits.sortOrder}
        type="number"
        inputMode="numeric"
        min="0"
        value={form.sort_order}
        onChange={(event) => set({ sort_order: event.target.value })}
        hint="Categories are listed from the lowest number to the highest. Use 1, 2, 3… to set the order."
      />
      <div className="asec-row">
        <span>
          <b>Show in store</b>
          <small>Turn off to hide the category from shoppers without deleting it.</small>
        </span>
        <Switch
          label="Show in store"
          checked={form.is_active}
          onChange={(value) => set({ is_active: value })}
        />
      </div>
      <ErrorMessage message={error} />
      <div className="row">
        <Button type="button" variant="ghost" className="grow" onClick={onCancel}>
          Cancel
        </Button>
        <Button loading={busy} className="grow">
          Save category
        </Button>
      </div>
    </form>
  );
}
