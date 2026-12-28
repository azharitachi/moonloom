import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { useAccess } from '../hooks/useAccess.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { hexOf } from '../../shared/lib/swatch.js';
import FilterEditor from './FilterEditor.jsx';

const NEW_FILTER = {
  id: null,
  label: '',
  type: 'custom',
  display: 'chips',
  is_active: true,
  collapsed: false,
  values: [],
};

// "+ Add" at the end of a filter's values: type a new value (Brand: Nike) and it is added to the filter and ticked for this product.
function AddValue({ filter, onSaved, onPick }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const label = text.trim();
    if (!label || busy) return;
    setBusy(true);
    setError('');
    try {
      const swatch = filter.display === 'swatches' ? hexOf(label) : null;
      const { filter: saved } = await adminApi.filters.update(filter.id, {
        label: filter.label,
        display: filter.display,
        is_active: filter.is_active,
        collapsed: filter.collapsed,
        values: [
          ...filter.values.map(({ id, label: name, swatch: colour }) => ({
            id,
            label: name,
            swatch: colour,
          })),
          { id: null, label, swatch },
        ],
      });
      onSaved(saved);
      const created = saved.values.find(
        (value) => value.label.toLowerCase() === label.toLowerCase(),
      );
      if (created) onPick(created.id);
      setText('');
      setOpen(false);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <Chip onClick={() => setOpen(true)} data-testid={`add-value-${filter.slug}`}>
        <Icon name="plus" /> Add
      </Chip>
    );
  return (
    <span className="quick-value">
      <input
        autoFocus
        aria-label={`New ${filter.label} value`}
        data-testid={`new-value-${filter.slug}`}
        value={text}
        maxLength={40}
        placeholder={`New ${filter.label.toLowerCase()}`}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault(); // Enter here adds the value, it must not save the product
            add();
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setOpen(false);
          }
        }}
      />
      <Button type="button" size="sm" loading={busy} onClick={add}>
        Add
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
      {error && (
        <span className="field-hint" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}

// For every custom filter the admin created (Brand, Material, Type …) choose this product's values.
// Values and whole filters can be added here, so the admin does not have to leave the product page.
export default function AttributePickers({ filters, valueIds, onChange, onFiltersChanged }) {
  const { can } = useAccess();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const custom = filters.filter((filter) => filter.type === 'custom');
  const canEdit = can('filters.edit');
  const toggle = (id) =>
    onChange(
      valueIds.includes(id) ? valueIds.filter((valueId) => valueId !== id) : [...valueIds, id],
    );
  const saved = (filter) =>
    onFiltersChanged(filters.map((item) => (item.id === filter.id ? filter : item)));
  const createFilter = async (body) => {
    await adminApi.filters.create({ ...body, type: 'custom' });
    onFiltersChanged((await adminApi.filters.list()).items);
    toast('Filter created');
    setCreating(false);
  };
  const newFilter = canEdit && (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        data-testid="new-filter"
        onClick={() => setCreating(true)}
      >
        <Icon name="plus" /> New filter
      </Button>
      <Sheet open={creating} onClose={() => setCreating(false)} title="New filter" variant="drawer">
        {/* the panel sits inside the product form in the React tree: its submit must not save the product */}
        <div onSubmit={(event) => event.stopPropagation()}>
          <FilterEditor
            key={creating ? 'open' : 'closed'}
            filter={NEW_FILTER}
            onSave={createFilter}
            onCancel={() => setCreating(false)}
          />
        </div>
      </Sheet>
    </>
  );

  if (!custom.length) {
    return (
      <Callout tone="tip" title="No custom filters yet">
        <p>
          Filters like Brand or Material let shoppers narrow the shop, and you tag your products
          with them here.
        </p>
        {canEdit ? newFilter : <p>Ask someone who manages filters to create them under Filters.</p>}
      </Callout>
    );
  }
  return (
    <div className="stack" style={{ gap: 18 }}>
      {custom.map((item) => (
        <div key={item.id}>
          <h3 className="pick-title">
            {item.label} {!item.is_active && <span className="muted">(hidden from shoppers)</span>}
          </h3>
          <div className="chip-row">
            {item.values.map((value) => (
              <Chip
                key={value.id}
                active={valueIds.includes(value.id)}
                swatch={item.display === 'swatches' ? value.swatch || '#e5dde8' : undefined}
                onClick={() => toggle(value.id)}
              >
                {value.label}
              </Chip>
            ))}
            {!item.values.length && <span className="muted">No values yet</span>}
            {canEdit && (
              <AddValue
                filter={item}
                onSaved={saved}
                onPick={(id) => onChange([...new Set([...valueIds, id])])}
              />
            )}
          </div>
        </div>
      ))}
      {newFilter}
    </div>
  );
}
