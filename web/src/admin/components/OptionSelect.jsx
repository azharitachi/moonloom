import { useState } from 'react';
import Field from '../../shared/components/ui/Field.jsx';
import Select from '../../shared/components/ui/Select.jsx';

const OTHER = '__other__';

// Dropdown fed by the store's filter values (Size / Colour). "Something else…" lets the admin type a one-off value.
export default function OptionSelect({
  label,
  icon,
  value,
  options: base,
  maxLength,
  onChange,
  placeholder,
  optional,
}) {
  // Standard = no real choice. An extra option (optional) has no such value: leaving it empty means the product does not use it.
  const options = optional || base.includes('Standard') ? base : [...base, 'Standard'];
  const known = options.includes(value);
  const [custom, setCustom] = useState(!!value && !known);
  if (custom) {
    // same label row + box height as the dropdown, so neighbouring fields stay level
    return (
      <Field
        label={
          <>
            {label}
            <button
              type="button"
              className="link-btn label-link"
              onClick={(event) => {
                event.preventDefault();
                setCustom(false);
                onChange('');
              }}
            >
              Pick from list
            </button>
          </>
        }
        icon={icon}
      >
        <input
          maxLength={maxLength}
          value={value}
          placeholder={placeholder}
          autoFocus={!value}
          onChange={(event) => onChange(event.target.value)}
        />
      </Field>
    );
  }
  const items = [
    ...(optional ? [{ value: '', label: 'None' }] : []),
    ...options.map((option) => ({ value: option, label: option })),
    { value: OTHER, label: 'Something else…' },
  ];
  return (
    <Field label={label} icon={icon} optional={optional}>
      <Select
        value={value}
        options={items}
        placeholder="Choose…"
        label={label}
        onChange={(other) => (other === OTHER ? (setCustom(true), onChange('')) : onChange(other))}
      />
    </Field>
  );
}
