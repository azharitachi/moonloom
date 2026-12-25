import { useEffect, useState } from 'react';
import { ordersApi } from '../../../shared/api/ordersApi.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { dayName, dayParts, formatDay, formatRange } from '../../../shared/lib/slots.js';

// Stores with time slots: the shopper picks a day, then a time window. Full slots show but cannot be chosen.
// `value` is { day, start } or null. `onRules({ required })` tells the checkout whether it may be left empty.
export default function SlotPicker({ value, onChange, onRules, pickup }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [shownDay, setShownDay] = useState(value?.day || '');

  useEffect(() => {
    ordersApi
      .slots()
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, []);

  const days = data?.days || [];
  const open = (day) => day.slots.some((slot) => !slot.full);
  const current = days.find((day) => day.day === shownDay) || days.find(open) || days[0];

  useEffect(() => {
    if (!data) return;
    onRules?.({ required: data.required });
    // a slot that filled up (or ended) while the shopper was on this page is dropped
    const stillOpen = value
      ? data.days
          .find((day) => day.day === value.day)
          ?.slots.some((slot) => slot.start === value.start && !slot.full)
      : true;
    if (!stillOpen) onChange(null);
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error)
    return (
      <p className="error-box" role="alert">
        {error}
      </p>
    );
  if (!data) return <section className="card slotpick" aria-busy="true" />;
  if (!data.enabled) return null;

  const title = pickup ? 'Pickup time' : 'Delivery time';
  const chosen =
    value &&
    days.find((day) => day.day === value.day)?.slots.find((slot) => slot.start === value.start);
  const word = (day) =>
    dayName(day, data.today).replace(/^(Today|Tomorrow)$/, (match) => match.toLowerCase());
  // Few days: all of them in a grid, nothing hidden off the edge. Many days: a row that scrolls, with the edge showing there is more.
  const roomy = days.length <= 8;

  return (
    <section className="card stack slotpick" id="slot-section" data-testid="slot-picker">
      <h2 className="card-title">
        {title} {!data.required && <small className="muted">Optional</small>}
      </h2>
      {!days.length ? (
        <p className="muted" data-testid="slot-none">
          No times are open right now. Please check again a little later.
        </p>
      ) : (
        <>
          {chosen ? (
            <p className="slot-summary" role="status" data-testid="slot-summary">
              <Icon name="check" />
              <span>
                {pickup ? 'Ready for pickup' : 'Arriving'} {word(value.day)},{' '}
                {formatRange(chosen.start, chosen.end)}
              </span>
            </p>
          ) : (
            <p className="slot-hint muted">
              {data.required ? '1. Choose a day  2. Choose a time' : 'Choose a day, then a time'}
            </p>
          )}
          <div
            className={`slot-days${roomy ? ' roomy' : ''}`}
            role="group"
            aria-label="Day"
            data-testid="slot-days"
          >
            {days.map((day) => (
              <button
                key={day.day}
                type="button"
                className={`slot-day${day.day === current.day ? ' on' : ''}${open(day) ? '' : ' full'}${value?.day === day.day ? ' has' : ''}`}
                aria-pressed={day.day === current.day}
                onClick={() => setShownDay(day.day)}
                data-testid={`slot-day-${day.day}`}
              >
                <b>{dayParts(day.day, data.today).top}</b>
                <small>{open(day) ? dayParts(day.day, data.today).sub : 'Full'}</small>
              </button>
            ))}
          </div>
          <h3 className="slot-for">
            Times for{' '}
            {['Today', 'Tomorrow'].includes(dayName(current.day, data.today))
              ? `${word(current.day)}, ${formatDay(current.day)}`
              : formatDay(current.day)}
          </h3>
          <div className="slot-times" role="radiogroup" aria-label="Time">
            {current.slots.map((slot) => {
              const on = value?.day === current.day && value?.start === slot.start;
              return (
                <button
                  key={slot.start}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={slot.full}
                  className={`slot-time${on ? ' on' : ''}`}
                  onClick={() =>
                    onChange(on && !data.required ? null : { day: current.day, start: slot.start })
                  }
                  data-testid={`slot-${current.day}-${slot.start}`}
                >
                  <span className="slot-dot" aria-hidden="true">
                    {on && <Icon name="check" />}
                  </span>
                  <b>{formatRange(slot.start, slot.end)}</b>
                  {slot.full ? (
                    <small>Full</small>
                  ) : slot.left !== null && slot.left <= 3 ? (
                    <small className="few">Only {slot.left} left</small>
                  ) : null}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
