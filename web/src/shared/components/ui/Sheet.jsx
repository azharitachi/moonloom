import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { focusables, trapTab } from '../../lib/focus.js';
import { useSideWidth } from '../../hooks/useSideWidth.js';
import Icon from './Icon.jsx';

// variant: 'bottom' (bottom sheet / desktop modal) | 'drawer' (bottom sheet / desktop side panel)
//          'left' (menu) | 'full' (full screen on phones)
export default function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  variant = 'bottom',
  headExtra = null,
}) {
  // side panels ('drawer') can be dragged wider or narrower; the width is remembered
  const { width, handle } = useSideWidth('sheet', 500);
  const side = variant === 'drawer';
  const panel = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose; // keeps the effect from re-running (and stealing focus) on every parent render

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const opener = document.activeElement;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        // Esc closes an open dropdown / palette first, and only then the panel
        const currentTarget = event.target;
        if (
          currentTarget?.closest?.('[role=listbox]') ||
          currentTarget?.getAttribute?.('aria-expanded') === 'true' ||
          currentTarget?.closest?.('.cp-root')
        )
          return;
        event.stopPropagation();
        closeRef.current();
        return;
      }
      trapTab(panel.current, event);
    };
    document.addEventListener('keydown', onKey, true);
    // focus the first field (or the primary action) so typing can start straight away; otherwise the panel itself
    const body = panel.current?.querySelector('.sheet-body');
    const marked = panel.current?.querySelector('[data-autofocus]');
    const target =
      body && focusables(body).find((el) => ['INPUT', 'TEXTAREA'].includes(el.tagName));
    (marked || target || panel.current)?.focus();
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey, true);
      if (opener && document.contains(opener)) opener.focus(); // back to where you were
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="sheet-root">
      <div className="sheet-backdrop" onClick={onClose} />
      <div
        className={`sheet sheet-${variant}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={panel}
        style={side ? { '--side-w': `${width}px` } : undefined}
      >
        {side && <div className="sheet-resize" {...handle} />}
        <div className="sheet-grab" aria-hidden="true" />
        <header className="sheet-head">
          <h2>{title}</h2>
          <span className="row" style={{ gap: 0 }}>
            {headExtra}
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="close" />
            </button>
          </span>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
