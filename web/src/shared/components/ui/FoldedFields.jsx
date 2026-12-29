import { useState } from 'react';
import Icon from './Icon.jsx';
import { useDetails } from './FormSection.jsx';

// A group of supporting fields inside a side panel or a section, folded to one line that says what is already set.
// open: force it open (for example when saving failed). "Show all details" elsewhere on the page opens it too.
export default function FoldedFields({ title, summary = '', open: force = false, children }) {
  const details = useDetails();
  const [mine, setMine] = useState(false);
  const open = mine || force || details.open;
  return (
    <div className={`ff${open ? ' is-open' : ''}`} data-more={title}>
      <button
        type="button"
        className="ff-head"
        aria-expanded={open}
        onClick={() => setMine(!open)}
        data-testid="more-toggle"
      >
        <span className="ff-text">
          <b>{title}</b>
          {summary && <small>{summary}</small>}
        </span>
        <Icon name="chevron" />
      </button>
      {open && <div className="ff-body">{children}</div>}
    </div>
  );
}
