import { useState } from 'react';
import Chip from '../../shared/components/ui/Chip.jsx';

// Multi-select chips with an "add your own" box. Used for sizes, colors and product attributes.
export default function ChipPicker({
  options,
  selected,
  onChange,
  allowCustom,
  placeholder = 'Add other…',
}) {
  const [extra, setExtra] = useState([]);
  const [text, setText] = useState('');
  const all = [...options, ...extra.filter((item) => !options.includes(item))];
  const toggle = (value) =>
    onChange(
      selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value],
    );

  const addCustom = () => {
    const items = text
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (!items.length) return;
    setExtra([...extra, ...items]);
    onChange([...new Set([...selected, ...items])]);
    setText('');
  };

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="chip-row">
        {all.map((item) => (
          <Chip key={item} active={selected.includes(item)} onClick={() => toggle(item)}>
            {item}
          </Chip>
        ))}
      </div>
      {allowCustom && (
        <div className="row">
          <input
            value={text}
            placeholder={placeholder}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addCustom();
              }
            }}
          />
          <button type="button" className="btn btn-soft btn-sm" onClick={addCustom}>
            Add
          </button>
        </div>
      )}
    </div>
  );
}
