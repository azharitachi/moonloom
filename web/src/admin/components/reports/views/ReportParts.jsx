// Pieces every report is built from: the table, number formats, the headline tile, bars, pills and sections.
import DataTable from '../../DataTable.jsx';
import { formatDateTime, formatNumber, formatPrice } from '../../../../shared/lib/format.js';

export function Table(props) {
  return <DataTable sortable {...props} />;
}

export const money = (value) => formatPrice(value);

export const num = (value) => formatNumber(value);

export const day = (iso) => (iso ? formatDateTime(iso) : '');

export const withId = (rows, callback = (result, index) => index) =>
  rows.map((row, index) => ({ ...row, id: row.id ?? callback(row, index) }));

// A tiny line of the net sales per period, drawn inside the hero tile.
function Spark({ values }) {
  if (values.length < 2 || values.every((value) => value === values[0])) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values
    .map(
      (value, index) =>
        `${(index / (values.length - 1)) * 100},${28 - ((value - lo) / (hi - lo || 1)) * 24}`,
    )
    .join(' ');
  return (
    <svg className="rp-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polyline
        points={pts}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function Tile({ label, value, hint, hero, change, spark }) {
  return (
    <div className={`rp-tile${hero ? ' lead' : ''}`}>
      <span>{label}</span>
      <b>{value}</b>
      {change !== undefined && change !== null && (
        <small className={`rp-delta ${change >= 0 ? 'rp-up' : 'rp-down'}`}>
          {change >= 0 ? '▲' : '▼'} {Math.abs(change)}% <em>vs the period before</em>
        </small>
      )}
      {change === null && <small>No sales in the period before</small>}
      {hint && <small>{hint}</small>}
      {spark && <Spark values={spark} />}
    </div>
  );
}

export function Bars({ rows, value, label, fmt = money }) {
  const max = Math.max(1, ...rows.map(value));
  const total = rows.reduce((currentTotal, row) => currentTotal + value(row), 0) || 1;
  return (
    <ol className="rp-bars">
      {rows.map((row, index) => (
        <li key={index}>
          <span className="rp-bars-name" title={label(row)}>
            {label(row)}
          </span>
          <span className="rp-bars-track">
            <i style={{ width: `${Math.max(1.5, (value(row) / max) * 100)}%` }} />
          </span>
          <b>{fmt(value(row))}</b>
          <small>{Math.round((value(row) / total) * 100)}%</small>
        </li>
      ))}
    </ol>
  );
}

export function Section({ title, hint, action, children }) {
  return (
    <section className="rp-card">
      <header className="rp-card-head">
        <div>
          <h3>{title}</h3>
          {hint && <p>{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

const STATUS_TONE = {
  pending: 'warn',
  confirmed: 'info',
  shipped: 'info',
  delivered: 'ok',
  cancelled: 'bad',
  returned: 'bad',
};

export function Pill({ status, label }) {
  return (
    <span className={`rp-pill rp-pill-${STATUS_TONE[status] || 'info'}`}>
      {label || status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export const hourName = (item) => `${item % 12 || 12} ${item < 12 ? 'am' : 'pm'}`;
