import React, { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';

// A dropdown that looks and behaves like the main app's: popover list, check mark on the chosen item, arrow keys and type-ahead.
export default function Select({ value, options, onChange, label, block = false, id, testId }) {
  const [open, setOpen] = useState(false);
  const [right, setRight] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const pop = useRef(null);
  const typed = useRef({ text: '', at: 0 });
  const current = options.find((option) => option.value === value);

  const close = (focus) => {
    setOpen(false);
    if (focus) button.current?.focus();
  };
  useEffect(() => {
    if (!open) return undefined;
    const items = [...pop.current.querySelectorAll('[role=option]')];
    setRight(
      root.current.getBoundingClientRect().left + pop.current.offsetWidth > window.innerWidth - 12,
    );
    (items.find((item) => item.getAttribute('aria-selected') === 'true') || items[0])?.focus();
    const outside = (event) => {
      if (!root.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  const pick = (next) => {
    close(true);
    if (next !== value) onChange(next);
  };
  const onListKey = (event) => {
    const list = [...pop.current.querySelectorAll('[role=option]')];
    const index = list.indexOf(document.activeElement);
    const move = (to) => {
      event.preventDefault();
      list[Math.max(0, Math.min(list.length - 1, to))]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(list.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'Tab') close();
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = Date.now();
      const lower = event.key.toLowerCase();
      typed.current = {
        text: now - typed.current.at > 700 ? lower : typed.current.text + lower,
        at: now,
      };
      const at = options.findIndex((option) =>
        String(option.label).toLowerCase().startsWith(typed.current.text),
      );
      if (at >= 0) list[at]?.focus();
    }
  };

  return (
    <div className={`sel${block ? ' block' : ''}`} ref={root} id={id} data-testid={testId}>
      <button
        type="button"
        className="sel-t"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label || 'Choose'}
        ref={button}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp'].includes(event.key) && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{current?.label ?? ''}</span>
        <Icon name="chev" />
      </button>
      {open && (
        <div className={`sel-pop${right ? ' r' : ''}`} ref={pop} onKeyDown={onListKey}>
          <div role="listbox" aria-label={label || 'Choose'}>
            {options.map((option) => (
              <button
                key={String(option.value)}
                type="button"
                role="option"
                className="sel-o"
                tabIndex={-1}
                aria-selected={option.value === value}
                onClick={() => pick(option.value)}
              >
                <span>{option.label}</span>
                {option.value === value ? <Icon name="check" /> : null}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
