// Page title with a one-line explanation of what the page is for, and actions on the right.
export default function PageHeader({ title, subtitle, children }) {
  return (
    <div className="admin-head">
      <div className="admin-head-text">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="admin-head-actions">{children}</div>}
    </div>
  );
}
