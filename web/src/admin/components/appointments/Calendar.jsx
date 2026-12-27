import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Badge from '../ui/Badge.jsx';
import EmptyBlock from '../ui/EmptyBlock.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, FormSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import {
  addDays,
  dayText,
  hoursText,
  range,
  STATUS_LABEL,
  STATUS_TONE,
  timeText,
  toMinutes,
} from '../../../shared/lib/appointments.js';
import { formatPrice } from '../../../shared/lib/format.js';

// The day, one column per person: who is booked when, what is free (tap it to book) and what is blocked.
export default function Calendar({ today, day, setDay, reloadKey, onOpen, onBook, config }) {
  const [view, setView] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    adminApi.appointments
      .day(day)
      .then(setView)
      .catch((failure) => setError(failure.message));
  }, [day]);
  useEffect(() => {
    setView(null);
    load();
  }, [load, reloadKey]);

  if (error) return <ErrorMessage message={error} />;
  const word = config.providerWord.toLowerCase();

  return (
    <div data-testid="calendar">
      <div className="apx-bar">
        <div className="apx-day">
          <Button
            variant="soft"
            size="sm"
            aria-label="Previous day"
            onClick={() => setDay(addDays(day, -1))}
          >
            ‹
          </Button>
          <Button
            variant="soft"
            size="sm"
            aria-label="Next day"
            onClick={() => setDay(addDays(day, 1))}
          >
            ›
          </Button>
          {day !== today && (
            <Button variant="ghost" size="sm" onClick={() => setDay(today)}>
              Today
            </Button>
          )}
        </div>
        <h2 data-testid="calendar-day">{dayText(day)}</h2>
        <input
          type="date"
          className="input"
          aria-label="Go to a day"
          value={day}
          onChange={(event) => event.target.value && setDay(event.target.value)}
          style={{ width: 160 }}
        />
        <span className="apx-grow" />
        <Button onClick={() => onBook({ day })} data-testid="new-booking">
          New booking
        </Button>
      </div>
      {!view ? (
        <FormSkeleton />
      ) : (
        <>
          <div className="apx-counts">
            <Badge tone="info">{view.counts.booked} booked</Badge>
            <Badge tone="ok">{view.counts.completed} visited</Badge>
            {view.counts.noShow > 0 && (
              <Badge tone="danger">{view.counts.noShow} did not come</Badge>
            )}
            {view.counts.cancelled > 0 && (
              <Badge tone="neutral">{view.counts.cancelled} cancelled</Badge>
            )}
          </div>
          {!view.providers.length ? (
            <EmptyBlock
              icon="users"
              title={`Add your first ${word}`}
              text={`Appointments are booked with a ${word}. Add who takes appointments, their hours and the services they do.`}
              action="Add people"
              to="/admin/providers"
            />
          ) : (
            <div className="apx-lanes">
              {view.providers.map((person) => (
                <Lane key={person.id} person={person} day={day} onOpen={onOpen} onBook={onBook} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Lane({ person, day, onOpen, onBook }) {
  const rows = [
    ...person.appointments.map((item) => ({ kind: 'visit', start: item.start, item })),
    ...person.off.map((item) => ({ kind: 'off', start: item.start, item })),
    ...person.free.map((item) => ({ kind: 'free', start: item.start, item })),
  ].sort(
    (left, right) =>
      toMinutes(left.start) - toMinutes(right.start) || left.kind.localeCompare(right.kind),
  );
  const working = person.working.length
    ? person.working.map((item) => range(item.start, item.end)).join(', ')
    : 'Not working this day';
  return (
    <section className="apx-lane" data-testid={`lane-${person.name}`}>
      <div className="apx-lane-head">
        {person.photo ? (
          <img className="apx-face" src={person.photo} alt="" />
        ) : (
          <span className="apx-face">{person.name.slice(0, 1).toUpperCase()}</span>
        )}
        <div>
          <strong>{person.name}</strong>
          <small>{working}</small>
        </div>
      </div>
      <div className="apx-rows">
        {!rows.length && <p className="apx-empty">Nothing on this day.</p>}
        {rows.map((row) => {
          if (row.kind === 'visit') {
            const item = row.item;
            return (
              <button
                key={item.id}
                type="button"
                className={`apx-row apx-visit is-${item.status}`}
                onClick={() => onOpen(item.id)}
                data-testid="appointment-row"
              >
                <span className="apx-time">
                  {timeText(item.start)}
                  <small>{hoursText(item.duration)}</small>
                </span>
                <span className="apx-body">
                  <strong>{item.customer.name}</strong>
                  <span>
                    {item.service} · {formatPrice(item.price)}
                  </span>
                  <br />
                  <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                </span>
              </button>
            );
          }
          if (row.kind === 'off')
            return (
              <div key={row.item.id} className="apx-row apx-off">
                <span className="apx-time">{range(row.item.start, row.item.end)}</span>
                <span className="apx-body">
                  <strong>Blocked</strong>
                  <span>{row.item.reason || 'Time off'}</span>
                </span>
              </div>
            );
          return (
            <button
              key={`free-${row.item.start}`}
              type="button"
              className="apx-row apx-free"
              onClick={() => onBook({ day, providerId: person.id })}
              data-testid="free-time"
            >
              <span className="apx-time">{timeText(row.item.start)}</span>
              <span className="apx-body">
                <strong>Free</strong>
                <span>until {timeText(row.item.end)}. Tap to book.</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
