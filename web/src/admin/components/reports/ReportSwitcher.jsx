import { useEffect, useMemo, useRef, useState } from 'react';
import { useIsMobile } from '../../../shared/hooks/useMediaQuery.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';

// "Sales summary ▾" – opens a searchable list of every report, grouped, each with a line on what it answers.
// Works from the keyboard: type to search, ↑ ↓ to move, Enter to open, Esc to close. A bottom sheet on phones.
export default function ReportSwitcher({ reports, groups, current, onPick }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const isMobile = useIsMobile();
  const root = useRef(null);
  const trigger = useRef(null);
  const input = useRef(null);
  const meta = reports.find((report) => report[0] === current) || reports[0];

  const shown = useMemo(() => {
    const lowerCase = query.trim().toLowerCase();
    return groups
      .map(([name, ids]) => [
        name,
        reports.filter(
          ([id, label, about]) =>
            ids.includes(id) &&
            (!lowerCase || `${label} ${about} ${name}`.toLowerCase().includes(lowerCase)),
        ),
      ])
      .filter(([, items]) => items.length);
  }, [reports, groups, query]);
  const flat = shown.flatMap(([, items]) => items);

  const close = () => {
    setOpen(false);
    setQuery('');
    trigger.current?.focus();
  };
  const pick = (id) => {
    onPick(id);
    close();
  };
  useEffect(() => {
    if (!open) return undefined;
    setCursor(
      Math.max(
        0,
        flat.findIndex((item) => item[0] === current),
      ),
    );
    input.current?.focus();
    if (isMobile) return undefined;
    const onDown = (event) => !root.current?.contains(event.target) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setCursor(0), [query]);
  useEffect(() => {
    if (open)
      root.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor, open]);

  const onKey = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((previousCursor) =>
        Math.max(
          0,
          Math.min(flat.length - 1, previousCursor + (event.key === 'ArrowDown' ? 1 : -1)),
        ),
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (flat[cursor]) pick(flat[cursor][0]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  const body = (
    <div className="rp-sw-panel" data-testid="rp-picker">
      <div className="rp-sw-search">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onKey}
          placeholder="Find a report"
          aria-label="Find a report"
          role="combobox"
          aria-expanded="true"
          aria-controls="rp-sw-list"
          aria-activedescendant={flat[cursor] ? `rp-opt-${flat[cursor][0]}` : undefined}
          data-testid="rp-switch-q"
        />
      </div>
      <div className="rp-sw-list" id="rp-sw-list" role="listbox" aria-label="Reports">
        {shown.map(([group, items]) => (
          <div key={group} role="group" aria-label={group}>
            <span className="rp-sw-group">{group}</span>
            {items.map(([id, label, about]) => (
              <button
                key={id}
                id={`rp-opt-${id}`}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={id === current}
                data-active={flat[cursor]?.[0] === id}
                className={`rp-sw-item${id === current ? ' on' : ''}`}
                onClick={() => pick(id)}
                onMouseMove={(event) =>
                  (event.movementX || event.movementY) &&
                  setCursor(flat.findIndex((item) => item[0] === id))
                }
                data-testid={`rp-pick-${id}`}
              >
                <b>{label}</b>
                <small>{about}</small>
              </button>
            ))}
          </div>
        ))}
        {!flat.length && <p className="rp-sw-empty">No report matches “{query}”.</p>}
      </div>
    </div>
  );

  return (
    <div className="rp-sw" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="rp-sw-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((previousOpen) => !previousOpen)}
        data-testid="rp-switch"
      >
        <span>
          <small>Report</small>
          <b>{meta[1]}</b>
        </span>
        <Icon name="chevron" />
      </button>
      {open &&
        (isMobile ? (
          <Sheet open onClose={close} title="Choose a report">
            {body}
          </Sheet>
        ) : (
          <div className="rp-sw-pop">{body}</div>
        ))}
    </div>
  );
}
