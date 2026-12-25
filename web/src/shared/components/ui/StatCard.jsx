import Icon from './Icon.jsx';

// A number with a label. With `to` it is a link, with `onClick` a button.
export default function StatCard({ label, value, tone, icon, hint, to, onClick }) {
  const body = (
    <>
      {icon && (
        <span className="stat-icon">
          <Icon name={icon} />
        </span>
      )}
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </>
  );
  const cls = `stat${tone ? ` stat-${tone}` : ''}`;
  if (onClick)
    return (
      <button type="button" className={cls} onClick={onClick}>
        {body}
      </button>
    );
  return to ? (
    <a className={cls} href={to}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
