import { useState } from 'react';

// Read-only stars, filled to the value (4.5 fills four and a half).
export default function Stars({ value, label }) {
  return (
    <span
      className="stars"
      style={{ '--fill': `${(Math.max(0, Math.min(5, value)) / 5) * 100}%` }}
      role="img"
      aria-label={label || `${value} out of 5 stars`}
    />
  );
}

// Five buttons that choose a rating. Arrow keys move between them, like radio buttons.
export function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  const onKey = (event) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    onChange(Math.min(5, Math.max(1, (value || 0) + step)));
  };
  return (
    <div className="star-picker" role="radiogroup" aria-label="Your rating" onKeyDown={onKey}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} star${star > 1 ? 's' : ''}`}
          tabIndex={value === star || (!value && star === 1) ? 0 : -1}
          className={star <= shown ? 'on' : ''}
          onClick={() => onChange(star)}
          onMouseEnter={() => setHover(star)}
          onMouseLeave={() => setHover(0)}
        >
          ★
        </button>
      ))}
      <span className="muted">
        {shown ? ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'][shown] : 'Tap a star'}
      </span>
    </div>
  );
}
