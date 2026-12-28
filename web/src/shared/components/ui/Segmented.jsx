// Arrow keys move between the options (like radio buttons); Tab leaves the group.
// variant="tabs": a plain row of text tabs with an underline (for a view switch such as All / Available now / Coming soon).
export default function Segmented({ options, value, onChange, variant = '' }) {
  const onKey = (event) => {
    const index = options.findIndex((option) => option.value === value);
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    onChange(next.value);
    requestAnimationFrame(() => event.currentTarget.querySelector('[aria-pressed=true]')?.focus());
  };
  return (
    <div className={`segmented ${variant}`.trim()} role="group" onKeyDown={onKey}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          tabIndex={
            option.value === value ||
            !options.some((currentOption) => currentOption.value === value)
              ? 0
              : -1
          }
          onClick={() => onChange(option.value)}
          data-testid={option.testid}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
