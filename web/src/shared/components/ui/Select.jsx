import { useEffect, useRef, useState } from 'react';
import { useIsMobile } from '../../hooks/useMediaQuery.js';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';

// Custom dropdown: bottom sheet on phones (big touch targets), popover on desktop.
// options: [{ value, label, swatch? }]
export default function Select({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  label,
  compact,
  disabled,
}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const root = useRef(null);
  const current = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open || isMobile) return undefined;
    const onDown = (event) => !root.current?.contains(event.target) && setOpen(false);
    const onKey = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, isMobile]);

  const trigger = useRef(null);
  const listRef = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const pick = (other) => {
    onChange(other);
    setOpen(false);
    trigger.current?.focus();
  };

  // when the list opens, move focus to the chosen option (or the first one) so the arrow keys work straight away
  useEffect(() => {
    if (!open || isMobile) return;
    const opts = [...(listRef.current?.querySelectorAll('[role=option]') || [])];
    (opts.find((opt) => opt.getAttribute('aria-selected') === 'true') || opts[0])?.focus();
  }, [open, isMobile]);

  const onTriggerKey = (event) => {
    if (['ArrowDown', 'ArrowUp'].includes(event.key) && !open) {
      event.preventDefault();
      setOpen(true);
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      event.key !== ' ' &&
      !open
    ) {
      // typing on a closed dropdown selects the matching choice, like a native <select>
      const hit = findMatch(event.key);
      if (hit) onChange(hit.value);
    }
  };
  function findMatch(ch) {
    const now = Date.now();
    typed.current = {
      text: now - typed.current.at > 700 ? ch.toLowerCase() : typed.current.text + ch.toLowerCase(),
      at: now,
    };
    return options.find((option) =>
      String(option.label).toLowerCase().startsWith(typed.current.text),
    );
  }
  const onListKey = (event) => {
    const opts = [...listRef.current.querySelectorAll('[role=option]')];
    const index = opts.indexOf(document.activeElement);
    const go = (page) => {
      event.preventDefault();
      opts[Math.max(0, Math.min(opts.length - 1, page))]?.focus();
    };
    if (event.key === 'ArrowDown') go(index + 1);
    else if (event.key === 'ArrowUp') go(index - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(opts.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    } else if (event.key === 'Tab') setOpen(false);
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const hit = findMatch(event.key);
      if (hit) opts[options.indexOf(hit)]?.focus();
    }
  };

  const list = (
    <ul
      className="select-list"
      role="listbox"
      ref={listRef}
      onKeyDown={onListKey}
      aria-label={label || placeholder}
    >
      {options.map((option) => (
        <li key={option.value}>
          <button
            type="button"
            role="option"
            aria-selected={option.value === value}
            tabIndex={-1}
            className="select-option"
            onClick={() => pick(option.value)}
          >
            {option.swatch && <span className="dot" style={{ background: option.swatch }} />}
            <span>{option.label}</span>
            {option.value === value && <Icon name="check" />}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className={`select${compact ? ' select-compact' : ''}`} ref={root}>
      <button
        type="button"
        ref={trigger}
        className="select-trigger"
        onClick={() => setOpen((previousOpen) => !previousOpen)}
        onKeyDown={onTriggerKey}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={current ? '' : 'placeholder'}>
          {current ? current.label : placeholder}
        </span>
        <Icon name="chevron" />
      </button>
      {open && !isMobile && <div className="select-pop">{list}</div>}
      {isMobile && (
        <Sheet open={open} onClose={() => setOpen(false)} title={label || placeholder}>
          {list}
        </Sheet>
      )}
    </div>
  );
}
