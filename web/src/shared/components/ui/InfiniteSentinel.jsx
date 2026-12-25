import { useEffect, useRef } from 'react';

// Invisible marker at the end of a list. When it scrolls near the viewport, load the next page.
export default function InfiniteSentinel({ more, loading, onMore, endText }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !more) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) onMore();
      },
      { rootMargin: '500px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [more, onMore, loading]);
  return (
    <div ref={ref} className="sentinel" aria-live="polite">
      {loading && more !== false && <span className="muted">Loading more…</span>}
      {!more && !loading && endText && <span className="muted">{endText}</span>}
    </div>
  );
}
