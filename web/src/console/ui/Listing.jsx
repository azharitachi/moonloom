import React from 'react';

// The shared look of a Console list: filter chips with counts, a search box, rows in one card, "Show more" at the bottom.
export const PAGE = 12;

// groups: [[key, label, tone?]]; counts: { key: number }
export function Filters({ groups, counts, active, onPick, find, onFind, placeholder, label }) {
  return (
    <div className="bl-tools">
      <div className="chips" role="tablist" aria-label={label}>
        {groups
          .filter(([key]) => counts[key] > 0 || key === active || key === 'all')
          .map(([key, text, tone]) => (
            <button
              type="button"
              role="tab"
              aria-selected={active === key}
              key={key}
              className={`chip${active === key ? ' on' : ''}${tone === 'bad' && counts[key] ? ' bad' : ''}`}
              data-testid={`filter-${key}`}
              onClick={() => onPick(key)}
            >
              {text} <b>{counts[key]}</b>
            </button>
          ))}
      </div>
      {onFind ? (
        <input
          type="search"
          className="bl-find"
          placeholder={placeholder}
          aria-label={placeholder}
          value={find}
          onChange={(event) => onFind(event.target.value)}
        />
      ) : null}
    </div>
  );
}

export function ShowMore({ left, onMore }) {
  if (left <= 0) return null;
  return (
    <button type="button" className="btn bl-more" onClick={onMore}>
      Show {Math.min(PAGE, left)} more ({left} left)
    </button>
  );
}

// "Today", "Yesterday", "Mon 7 Dec": the heading of a day's rows
export function dayLabel(iso) {
  const day = new Date(iso);
  const start = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const gap = Math.round((start(new Date()) - start(day)) / 864e5);
  if (gap === 0) return 'Today';
  if (gap === 1) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const clock = (iso) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// a round letter for a person or store
export function Avatar({ name, tone }) {
  return (
    <span className={`ls-av${tone ? ` ${tone}` : ''}`} aria-hidden="true">
      {String(name || '?')
        .trim()
        .charAt(0)
        .toUpperCase()}
    </span>
  );
}
