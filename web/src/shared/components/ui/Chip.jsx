export default function Chip({
  active,
  count,
  swatch,
  square,
  children,
  className = '',
  ...props
}) {
  return (
    <button
      type="button"
      aria-pressed={!!active}
      className={`chip${active ? ' active' : ''}${square ? ' chip-square' : ''} ${className}`}
      {...props}
    >
      {swatch && <span className="dot" style={{ background: swatch }} />}
      {children}
      {count !== undefined && <span className="count">{count}</span>}
    </button>
  );
}
