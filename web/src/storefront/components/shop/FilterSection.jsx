import { useState } from 'react';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import FilterBody, { selectedOf } from './FilterBody.jsx';

// One collapsible filter. `apply(nextParams)` is the only way it changes anything,
// so the same section works live on desktop and inside the mobile sheet draft.
// It starts open when it is one of the first `open_first` filters (admin setting) or has a selection.
export default function FilterSection({ facet, params, apply, index = 0 }) {
  const { open_first } = useSite().filter_ui;
  const selected = selectedOf(facet, params);
  const [open, setOpen] = useState(selected.length > 0 || index < open_first);

  return (
    <section className="fsec">
      <button
        type="button"
        className="fsec-head"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span>{facet.label}</span>
        {selected.length > 0 && (
          <span className="fsec-count">{facet.type === 'price' ? '1' : selected.length}</span>
        )}
        <Icon name={open ? 'up' : 'down'} />
      </button>
      {open && (
        <div className="fsec-body">
          <FilterBody facet={facet} params={params} apply={apply} />
        </div>
      )}
    </section>
  );
}
