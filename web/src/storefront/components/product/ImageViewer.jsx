import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { focusables, trapTab } from '../../../shared/lib/focus.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// A product photo shown large, on top of the page. Arrows (or the keyboard) move between photos; a click zooms in.
export default function ImageViewer({ images, name, start, onClose }) {
  const [index, setIndex] = useState(start);
  const [zoom, setZoom] = useState(false);
  const panel = useRef(null);
  const step = (by) => {
    setZoom(false);
    setIndex((now) => (now + by + images.length) % images.length);
  };

  useEffect(() => {
    const opener = document.activeElement;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    focusables(panel.current)[0]?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowRight') step(1);
      else if (event.key === 'ArrowLeft') step(-1);
      else trapTab(panel.current, event);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div
      className="viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`${name} photos`}
      ref={panel}
    >
      <button type="button" className="viewer-close" onClick={onClose} aria-label="Close photos">
        <Icon name="close" />
      </button>
      <span className="viewer-count">
        {index + 1} / {images.length}
      </span>
      {images.length > 1 && (
        <button
          type="button"
          className="viewer-nav prev"
          onClick={() => step(-1)}
          aria-label="Previous photo"
        >
          <Icon name="left" />
        </button>
      )}
      <div
        className="viewer-stage"
        onClick={(event) => event.target === event.currentTarget && onClose()}
      >
        <img
          src={images[index]}
          alt={`${name} photo ${index + 1}`}
          className={zoom ? 'zoomed' : ''}
          onClick={() => setZoom((now) => !now)}
        />
      </div>
      {images.length > 1 && (
        <button
          type="button"
          className="viewer-nav next"
          onClick={() => step(1)}
          aria-label="Next photo"
        >
          <Icon name="right" />
        </button>
      )}
    </div>,
    document.body,
  );
}
