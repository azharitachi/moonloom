import { useCallback, useEffect, useRef, useState } from 'react';

// A side panel the user can make wider or narrower by dragging its inner edge (or with the arrow keys on the handle).
// The width is remembered per kind of panel, so it is the same next time. Double-click the handle to go back to the default.
const MIN = 340;
const clamp = (item, max) => Math.round(Math.max(MIN, Math.min(item, max)));
const limit = () => Math.max(MIN, Math.min(window.innerWidth - 80, 1100));

export function useSideWidth(key, initial = 500, { edge = 'left' } = {}) {
  const store = `ml_w_${key}`;
  const [width, setWidth] = useState(() => {
    const number = Number(localStorage.getItem(store));
    return number ? clamp(number, limit()) : initial;
  });
  const drag = useRef(null);
  const save = (item) => {
    try {
      localStorage.setItem(store, String(item));
    } catch {
      /* private mode: it just will not be remembered */
    }
  };

  // keep it inside the window when the window gets smaller
  useEffect(() => {
    const on = () => setWidth((previousWidth) => clamp(previousWidth, limit()));
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const onPointerDown = useCallback(
    (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      drag.current = { x: event.clientX, w: width };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      document.documentElement.classList.add('resizing');
    },
    [width],
  );
  const onPointerMove = useCallback(
    (event) => {
      const { current } = drag;
      if (!current) return;
      const dx = event.clientX - current.x;
      setWidth(clamp(edge === 'left' ? current.w - dx : current.w + dx, limit())); // a panel on the right grows when dragged left
    },
    [edge],
  );
  const end = useCallback(() => {
    if (!drag.current) return;
    drag.current = null;
    document.documentElement.classList.remove('resizing');
    setWidth((previousWidth) => (save(previousWidth), previousWidth));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const onKeyDown = (event) => {
    const step = event.shiftKey ? 80 : 20;
    const grow = edge === 'left' ? 'ArrowLeft' : 'ArrowRight';
    const shrink = edge === 'left' ? 'ArrowRight' : 'ArrowLeft';
    if (event.key !== grow && event.key !== shrink) return;
    event.preventDefault();
    setWidth((previousWidth) => {
      const currentClamp = clamp(
        event.key === grow ? previousWidth + step : previousWidth - step,
        limit(),
      );
      save(currentClamp);
      return currentClamp;
    });
  };
  const reset = () => {
    setWidth(initial);
    save(initial);
  };

  const handle = {
    role: 'separator',
    'aria-orientation': 'vertical',
    'aria-label':
      'Resize the panel. Drag, or use the left and right arrow keys. Double-click to reset.',
    'aria-valuenow': width,
    'aria-valuemin': MIN,
    tabIndex: 0,
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown,
    onDoubleClick: reset,
  };
  return { width, handle };
}
