import { Link } from 'react-router-dom';

// <Button to="/x"> renders a router link styled as a button.
export default function Button({
  variant = 'primary',
  size,
  block,
  loading,
  to,
  className = '',
  children,
  ...props
}) {
  const cls = `btn btn-${variant}${size ? ` btn-${size}` : ''}${block ? ' btn-block' : ''} ${className}`;
  if (to)
    return (
      <Link to={to} className={cls} {...props}>
        {children}
      </Link>
    );
  return (
    <button className={cls} disabled={loading || props.disabled} {...props}>
      {loading ? 'Please wait…' : children}
    </button>
  );
}
