import { useEffect, useState } from 'react';
import {
  dayNumberOf,
  dayText,
  monthOf,
  timeText,
  toMinutes,
  weekdayShort,
} from '../../../shared/lib/appointments.js';
import { ErrorMessage, Spinner } from '../../../shared/components/ui/Feedback.jsx';

const PARTS = [
  ['Morning', 0, 12 * 60],
  ['Afternoon', 12 * 60, 17 * 60],
  ['Evening', 17 * 60, 24 * 60],
];

// A day strip and the free start times of that day, grouped into morning, afternoon and evening.
// `days` = [{ day, slots: [{ start }] }]; `value` = { day, start }
export function DayAndTime({ days, value, onChange }) {
  const withTimes = days.filter((item) => item.slots.length);
  const [day, setDay] = useState(value?.day || withTimes[0]?.day || '');
  useEffect(() => {
    if (!days.some((item) => item.day === day && item.slots.length))
      setDay(withTimes[0]?.day || '');
  }, [days]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!withTimes.length)
    return (
      <p className="muted" data-testid="no-times">
        Nothing is free in the coming days. Please check again soon or call us.
      </p>
    );
  const slots = days.find((item) => item.day === day)?.slots || [];
  return (
    <div>
      <div className="bk-days" data-testid="day-strip" role="group" aria-label="Day">
        {days.map((item, index) => (
          <button
            key={item.day}
            type="button"
            className="bk-day"
            aria-pressed={item.day === day}
            disabled={!item.slots.length}
            onClick={() => setDay(item.day)}
            data-testid={`day-${item.day}`}
          >
            <small>
              {index === 0 || dayNumberOf(item.day) === 1
                ? monthOf(item.day).slice(0, 3)
                : weekdayShort(item.day)}
            </small>
            <b>{dayNumberOf(item.day)}</b>
            <small>{weekdayShort(item.day)}</small>
          </button>
        ))}
      </div>
      <h3 className="bk-part" style={{ marginTop: 6 }}>
        {dayText(day)}
      </h3>
      {PARTS.map(([label, from, to]) => {
        const part = slots.filter(
          (slot) => toMinutes(slot.start) >= from && toMinutes(slot.start) < to,
        );
        return part.length ? (
          <div key={label}>
            <h4 className="bk-part">{label}</h4>
            <div className="bk-times">
              {part.map((slot) => (
                <button
                  key={slot.start}
                  type="button"
                  className="bk-time"
                  aria-pressed={value?.day === day && value?.start === slot.start}
                  onClick={() => onChange({ day, start: slot.start })}
                  data-testid={`time-${slot.start}`}
                >
                  {timeText(slot.start)}
                </button>
              ))}
            </div>
          </div>
        ) : null;
      })}
    </div>
  );
}

// Step 3 of booking.
export default function TimeStep({ load, value, onPick }) {
  const [days, setDays] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setDays(null);
    load()
      .then((out) => setDays(out.days))
      .catch((failure) => setError(failure.message));
  }, [load]);
  if (error) return <ErrorMessage message={error} />;
  if (!days) return <Spinner />;
  return (
    <div data-testid="step-time">
      <DayAndTime days={days} value={value} onChange={onPick} />
    </div>
  );
}
