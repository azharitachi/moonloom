import { useState } from 'react';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { useDetails } from '../../../shared/components/ui/FormSection.jsx';

// A titled card used by every Appearance section.
// optional: the card is folded to one line until opened; `summary` says what is set ("Main colour #1d4ed8").
export default function Section({
  title,
  hint,
  children,
  optional = false,
  summary = '',
  open: startOpen = false,
}) {
  const details = useDetails();
  const [mine, setMine] = useState(startOpen);
  if (!optional)
    return (
      <section className="card stack ap-section">
        <div>
          <h2 className="card-title" style={{ marginBottom: 2 }}>
            {title}
          </h2>
          {hint && <p className="muted">{hint}</p>}
        </div>
        {children}
      </section>
    );
  const open = mine || details.open;
  return (
    <section className={`card ap-section ap-fold${open ? ' is-open' : ''}`} data-more={title}>
      <button
        type="button"
        className="ap-fold-head"
        aria-expanded={open}
        onClick={() => setMine(!open)}
        data-testid="more-toggle"
      >
        <span className="ap-fold-text">
          <b>{title}</b>
          {summary && <small>{summary}</small>}
        </span>
        <Icon name="chevron" />
      </button>
      {open && (
        <div className="ap-fold-body stack">
          {hint && <p className="muted">{hint}</p>}
          {children}
        </div>
      )}
    </section>
  );
}
