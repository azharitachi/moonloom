import { useState } from 'react';
import Icon from '../../shared/components/ui/Icon.jsx';
import { LIMITS as limits } from '../../shared/lib/limits.js';
import { hexOf } from '../../shared/lib/swatch.js';

// Editable list of a filter's values. Swatch picker shown only for swatch-style filters.
export default function ValueEditor({ values, onChange, withSwatch }) {
  const [bulk, setBulk] = useState('');
  const update = (index, patch) =>
    onChange(
      values.map((value, position) => (position === index ? { ...value, ...patch } : value)),
    );
  const move = (index, data) => {
    const next = [...values];
    const innerIndex = index + data;
    if (innerIndex < 0 || innerIndex >= next.length) return;
    [next[index], next[innerIndex]] = [next[innerIndex], next[index]];
    onChange(next);
  };
  const addBulk = () => {
    const items = bulk
      .split(/[,\n]/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (!items.length) return;
    onChange([
      ...values,
      ...items.map((label) => ({ id: null, label, swatch: withSwatch ? hexOf(label) : null })),
    ]);
    setBulk('');
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      {!values.length && (
        <p className="field-hint">No options yet. Type some below and press Enter.</p>
      )}
      {values.map((value, index) => (
        <div className="vrow" key={value.id || `n${index}`}>
          {withSwatch && (
            <input
              type="color"
              className="swatch-input"
              value={value.swatch || hexOf(value.label) || '#cccccc'}
              onChange={(event) => update(index, { swatch: event.target.value })}
              aria-label="Colour"
            />
          )}
          <input
            value={value.label}
            maxLength={limits.filterValue}
            onChange={(event) => update(index, { label: event.target.value })}
            aria-label="Option name"
            placeholder="Option name"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={() => move(index, -1)}
            disabled={index === 0}
            aria-label="Move up"
          >
            <Icon name="up" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => move(index, 1)}
            disabled={index === values.length - 1}
            aria-label="Move down"
          >
            <Icon name="down" />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onChange(values.filter((_, position) => position !== index))}
            aria-label="Remove value"
          >
            <Icon name="trash" />
          </button>
        </div>
      ))}
      <div className="row">
        <input
          maxLength={limits.filterValue * 20}
          placeholder="Type options, separated by commas — e.g. Cotton, Satin, Silk"
          value={bulk}
          onChange={(event) => setBulk(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              addBulk();
            }
          }}
        />
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={addBulk}
          disabled={!bulk.trim()}
        >
          Add
        </button>
      </div>
    </div>
  );
}
