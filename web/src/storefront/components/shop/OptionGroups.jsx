import { useMemo, useState } from 'react';
import { swatchOf } from '../../../shared/lib/swatch.js';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Chip from '../../../shared/components/ui/Chip.jsx';

const useCounts = () => useSite().filter_ui.show_counts;

const FIRST = 5;
const STEP = 10;

// Shows the 5 most popular options of a filter; "Show 10 more" reveals the next 10 (still ordered by popularity).
// Selected options stay visible even when they sit further down. Sizes keep their natural order (S, M, L…).
function useLimited(facet, isOn) {
  const [limit, setLimit] = useState(FIRST);
  const sorted = useMemo(() => {
    const list = facet.options.map((option, index) => ({ o: option, i: index }));
    if (facet.type !== 'size')
      list.sort((first, right) => right.o.count - first.o.count || first.i - right.i);
    return list.map((item) => item.o);
  }, [facet.options, facet.type]);
  const shown = sorted.filter((item, index) => index < limit || isOn(item));
  const left = sorted.length - shown.length;
  const more = left > 0 && (
    <button type="button" className="link-btn show-more" onClick={() => setLimit(limit + STEP)}>
      Show {Math.min(STEP, left)} more <span className="muted">({left} left)</span>
    </button>
  );
  const less = left === 0 && limit > FIRST && sorted.length > FIRST && (
    <button type="button" className="link-btn show-more" onClick={() => setLimit(FIRST)}>
      Show less
    </button>
  );
  return { shown, footer: more || less || null };
}

// The three ways a filter's options can be displayed. `isOn(option)` / `onToggle(option)` come from the section.

export function ChipOptions({ facet, isOn, onToggle }) {
  const counts = useCounts();
  const square = facet.type === 'size';
  const { shown, footer } = useLimited(facet, isOn);
  return (
    <div>
      <div className="chip-row">
        {shown.map((item) => (
          <Chip
            key={item.value}
            active={isOn(item)}
            square={square}
            onClick={() => onToggle(item)}
            count={square || !counts ? undefined : item.count}
          >
            {item.label}
          </Chip>
        ))}
      </div>
      {footer}
    </div>
  );
}

export function SwatchOptions({ facet, isOn, onToggle }) {
  const counts = useCounts();
  const { shown, footer } = useLimited(facet, isOn);
  return (
    <div>
      <div className="chip-row">
        {shown.map((item) => (
          <Chip
            key={item.value}
            active={isOn(item)}
            swatch={swatchOf(item.label, item.swatch) || '#e5dde8'}
            onClick={() => onToggle(item)}
            count={counts ? item.count : undefined}
          >
            {item.label}
          </Chip>
        ))}
      </div>
      {footer}
    </div>
  );
}

export function ListOptions({ facet, isOn, onToggle }) {
  const counts = useCounts();
  const { shown, footer } = useLimited(facet, isOn);
  return (
    <div>
      {shown.map((item) => (
        <label key={item.value} className="check list-option">
          <input type="checkbox" checked={isOn(item)} onChange={() => onToggle(item)} />
          <span className="grow">{item.label}</span>
          {counts && <span className="muted">{item.count}</span>}
        </label>
      ))}
      {footer}
    </div>
  );
}
