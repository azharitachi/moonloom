import Icon from './Icon.jsx';
import Button from './Button.jsx';

export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="spin-wrap" role="status" aria-live="polite" data-testid="loading">
      <span className="spin" aria-hidden="true" />
      <span className="muted small">{label}</span>
    </div>
  );
}

// Grey shapes that stand where the content will be, so the page does not jump when the data arrives.
export function TableSkeleton({ rows = 6, cols = 4 }) {
  return (
    <div
      className="sk-table"
      role="status"
      aria-busy="true"
      aria-label="Loading"
      data-testid="loading"
    >
      <div className="sk-row sk-head">
        {Array.from({ length: cols }, (_, index) => (
          <span
            key={index}
            className="skeleton"
            style={{ width: `${40 + ((index * 17) % 30)}%` }}
          />
        ))}
      </div>
      {Array.from({ length: rows }, (_, index) => (
        <div className="sk-row" key={index}>
          {Array.from({ length: cols }, (_, position) => (
            <span
              key={position}
              className="skeleton"
              style={{
                width: `${position === 0 ? 70 : 35 + ((index * 13 + position * 29) % 45)}%`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

// Labels and inputs, for a settings form
export function FormSkeleton({ fields = 5 }) {
  return (
    <div
      className="sk-form"
      role="status"
      aria-busy="true"
      aria-label="Loading"
      data-testid="loading"
    >
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="sk-field">
          <span className="skeleton sk-label" />
          <span className="skeleton sk-input" />
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div
      className="sk-page"
      role="status"
      aria-busy="true"
      aria-label="Loading"
      data-testid="loading"
    >
      <span className="skeleton sk-title" />
      <span className="skeleton sk-line" style={{ width: '55%' }} />
      <div className="sk-cards">
        {Array.from({ length: 3 }, (_, index) => (
          <span key={index} className="skeleton sk-card" />
        ))}
      </div>
      <TableSkeleton rows={4} />
    </div>
  );
}

export function ErrorMessage({ message }) {
  return message ? (
    <p className="error-box" role="alert">
      {message}
    </p>
  ) : null;
}

export function EmptyState({ icon = 'bag', title, text, to, action }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <h2>{title}</h2>
      {text && <p className="muted">{text}</p>}
      {to && <Button to={to}>{action}</Button>}
    </div>
  );
}

export function Skeleton({ height = 20, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} />;
}
