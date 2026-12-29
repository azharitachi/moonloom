import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import FormSection, { MoreDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { formatPrice } from '../../shared/lib/format.js';
import {
  dayName,
  formatClock,
  formatDay,
  formatRange,
  WEEKDAYS,
  WEEK_ORDER,
} from '../../shared/lib/slots.js';
import './slots.css';

const clockOptions = (list) => list.map((value) => ({ value, label: formatClock(value) }));
const HALF_HOURS = Array.from(
  { length: 48 },
  (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`,
);
const START_OPTIONS = clockOptions(HALF_HOURS);
const END_OPTIONS = clockOptions([...HALF_HOURS.slice(1), '23:59']);
const NOTICE_OPTIONS = [
  [0, 'No notice'],
  [60, '1 hour'],
  [120, '2 hours'],
  [240, '4 hours'],
  [720, '12 hours'],
  [1440, '1 day'],
  [2880, '2 days'],
];
const AHEAD_OPTIONS = [3, 7, 14, 30];
const ZONES = [
  ['Asia/Karachi', 'Pakistan (Karachi)'],
  ['Asia/Dubai', 'UAE (Dubai)'],
  ['Asia/Riyadh', 'Saudi Arabia (Riyadh)'],
  ['Asia/Kolkata', 'India (Kolkata)'],
  ['Europe/London', 'United Kingdom (London)'],
  ['America/New_York', 'United States (New York)'],
];
const zoneOptions = (current) =>
  (ZONES.some(([value]) => value === current) ? ZONES : [[current, current], ...ZONES]).map(
    ([value, label]) => ({ value, label }),
  );
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const byTime = (left, right) => left.day - right.day || minutes(left.start) - minutes(right.start);

// "3:05 pm" where the store is, for the worked example under "Notice needed"
function clockIn(timezone, plusMinutes = 0) {
  try {
    return new Date(Date.now() + plusMinutes * 60_000).toLocaleTimeString('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function AdminSlots() {
  const [cfg, setCfg] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminApi.slots
      .config()
      .then((result) => setCfg(result.config))
      .catch((failure) => setError(failure.message));
  }, []);
  // a store that already uses slots opens on its bookings; a new one opens on the setup
  const tabs = cfg?.windows.length ? ['bookings', 'setup'] : ['setup', 'bookings'];
  const [tab, setTab] = useTabParam(tabs);
  return (
    <div className="stack" style={{ gap: 16 }} data-testid="slots-page">
      <PageHeader
        title="Time slots"
        subtitle="Let shoppers choose a day and a time window for delivery or pickup. You decide the windows and how many orders each one takes."
      />
      {cfg && !cfg.enabled ? (
        <Callout tone="info" title="Time slots are not switched on for this store">
          Ask your service provider to turn them on.
        </Callout>
      ) : !cfg ? (
        error ? (
          <ErrorMessage message={error} />
        ) : (
          <FormSkeleton />
        )
      ) : (
        <>
          <Segmented
            value={tab}
            onChange={setTab}
            options={tabs.map((value) => ({
              value,
              label: value === 'bookings' ? 'Bookings' : 'Setup',
              testid: `slots-tab-${value}`,
            }))}
          />
          {tab === 'bookings' ? <Bookings /> : <Setup initial={cfg} onSaved={setCfg} />}
        </>
      )}
    </div>
  );
}

// ---- setup ---------------------------------------------------------------------------------------------------------------------
function Setup({ initial, onSaved }) {
  const [cfg, setCfg] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dayOff, setDayOff] = useState('');
  const toast = useToast();
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const patch = (values) => setCfg((previous) => ({ ...previous, ...values }));

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const today = new Date().toISOString().slice(0, 10);
      const result = await adminApi.slots.save({
        ...cfg,
        closed: cfg.closed.filter((day) => day >= today),
      });
      setCfg(result.config);
      setSaved(result.config);
      onSaved(result.config);
      toast('Time slots saved');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const setCapacity = (index, capacity) =>
    patch({
      windows: cfg.windows.map((item, other) =>
        other === index ? { ...item, capacity: Math.max(0, Math.min(1000, capacity)) } : item,
      ),
    });

  return (
    <div className="stack" style={{ gap: 18 }}>
      <ErrorMessage message={error} />
      {!cfg.windows.length && (
        <Callout tone="warn">
          Add at least one slot below, or shoppers are not asked for a time.
        </Callout>
      )}

      <FormSection
        title="Weekly slots"
        description="Say when you open and how long each slot is, and the whole week is filled in. Then change any slot right where it is."
      >
        <SlotBuilder
          windows={cfg.windows}
          onAdd={(list) => patch({ windows: [...cfg.windows, ...list].sort(byTime) })}
        />
        <div className="slot-week">
          {WEEK_ORDER.map((day) => {
            const mine = cfg.windows
              .map((item, index) => ({ item, index }))
              .filter(({ item }) => item.day === day);
            return (
              <div className="slot-weekday" key={day} data-testid={`slots-day-${day}`}>
                <div className="slot-weekday-name">
                  <b>{WEEKDAYS[day]}</b>
                  {!mine.length && <small className="muted">Closed</small>}
                  {mine.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        patch({ windows: cfg.windows.filter((item) => item.day !== day) })
                      }
                    >
                      Close this day
                    </Button>
                  )}
                </div>
                <div className="slot-weekday-slots">
                  {mine.map(({ item, index }) => (
                    <div className="slot-pill" key={index} data-testid="slot-pill">
                      <b>{formatRange(item.start, item.end)}</b>
                      <span className="slot-step">
                        <button
                          type="button"
                          aria-label={`Fewer orders for ${formatRange(item.start, item.end)}`}
                          disabled={!item.capacity}
                          onClick={() => setCapacity(index, item.capacity - 1)}
                        >
                          −
                        </button>
                        <span>{item.capacity ? item.capacity : 'No limit'}</span>
                        <button
                          type="button"
                          aria-label={`More orders for ${formatRange(item.start, item.end)}`}
                          onClick={() => setCapacity(index, item.capacity + 1)}
                        >
                          +
                        </button>
                      </span>
                      <button
                        type="button"
                        className="slot-x"
                        aria-label={`Remove ${formatRange(item.start, item.end)} on ${WEEKDAYS[day]}`}
                        onClick={() =>
                          patch({ windows: cfg.windows.filter((_, other) => other !== index) })
                        }
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </FormSection>

      <FormSection title="Rules" description="When shoppers can book, and how far ahead.">
        <div className="slot-rules">
          <div className="stack" style={{ gap: 6 }}>
            <span className="field-label">Choosing a slot</span>
            <Segmented
              value={cfg.required ? 'required' : 'optional'}
              onChange={(value) => patch({ required: value === 'required' })}
              options={[
                { value: 'required', label: 'Required' },
                { value: 'optional', label: 'Optional' },
              ]}
            />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span className="field-label">Notice needed</span>
            <Select
              label="Notice needed"
              value={cfg.lead_minutes}
              onChange={(value) => patch({ lead_minutes: value })}
              options={NOTICE_OPTIONS.map(([value, label]) => ({ value, label }))}
            />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span className="field-label">Days shown</span>
            <Select
              label="Days shown"
              value={cfg.days_ahead}
              onChange={(value) => patch({ days_ahead: value })}
              options={AHEAD_OPTIONS.map((value) => ({ value, label: `${value} days` }))}
            />
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <span className="field-label">Time zone</span>
            <Select
              label="Time zone"
              value={cfg.timezone}
              onChange={(value) => patch({ timezone: value })}
              options={zoneOptions(cfg.timezone)}
            />
          </div>
        </div>
        <p className="muted" data-testid="slots-example">
          Example: it is {clockIn(cfg.timezone)} where your shop is. With{' '}
          {NOTICE_OPTIONS.find(([value]) => value === cfg.lead_minutes)?.[1].toLowerCase() ||
            `${cfg.lead_minutes} minutes`}{' '}
          of notice, a shopper can book a slot that starts at{' '}
          {clockIn(cfg.timezone, cfg.lead_minutes)} or later.
        </p>
      </FormSection>

      <MoreDetails hint="Optional. Booking works without these." />
      <FormSection
        optional
        title="Days off"
        summary={
          cfg.closed?.length
            ? `${cfg.closed.length} day${cfg.closed.length === 1 ? '' : 's'} off`
            : 'None'
        }
        description="Holidays and other days with no slots. Shoppers cannot book these dates."
      >
        <div className="row" style={{ gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
          <Field
            label="Date"
            type="date"
            value={dayOff}
            onChange={(event) => setDayOff(event.target.value)}
            data-testid="slots-dayoff"
          />
          <Button
            type="button"
            variant="soft"
            disabled={!dayOff || cfg.closed.includes(dayOff)}
            onClick={() => {
              patch({ closed: [...cfg.closed, dayOff].sort() });
              setDayOff('');
            }}
            data-testid="slots-dayoff-add"
          >
            Add day off
          </Button>
        </div>
        {cfg.closed.length > 0 && (
          <div className="chip-row">
            {cfg.closed.map((day) => (
              <Chip
                key={day}
                onClick={() => patch({ closed: cfg.closed.filter((item) => item !== day) })}
                title="Remove this day off"
              >
                {formatDay(day)} ✕
              </Chip>
            ))}
          </div>
        )}
      </FormSection>

      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={save}
        onCancel={dirty ? () => setCfg(saved) : undefined}
        label="Save time slots"
      />
    </div>
  );
}

// "Open Mon–Sat, 9 am to 5 pm, in 2-hour slots, 10 orders each": one line that fills in the week. Shows what it will add before it does.
const EVERY = [
  [30, '30 minutes'],
  [60, '1 hour'],
  [90, '90 minutes'],
  [120, '2 hours'],
  [180, '3 hours'],
  [240, '4 hours'],
  [0, 'one slot'],
];
const addMinutes = (hhmm, extra) => {
  const total = minutes(hhmm) + extra;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
// "Mon–Sat" for a run of days, otherwise "Mon, Wed, Fri"
function dayRange(days) {
  const order = WEEK_ORDER.filter((day) => days.includes(day));
  const short = (day) => WEEKDAYS[day].slice(0, 3);
  const run = order.every(
    (day, index) =>
      index === 0 || WEEK_ORDER.indexOf(day) === WEEK_ORDER.indexOf(order[index - 1]) + 1,
  );
  if (order.length > 2 && run) return `${short(order[0])}–${short(order.at(-1))}`;
  return order.map(short).join(', ');
}

function SlotBuilder({ windows, onAdd }) {
  const [form, setForm] = useState({
    days: [1, 2, 3, 4, 5, 6],
    start: '09:00',
    end: '17:00',
    every: 120,
    capacity: '10',
  });
  const toast = useToast();
  const set = (patch) => setForm((previous) => ({ ...previous, ...patch }));
  const toggle = (day) =>
    set({
      days: form.days.includes(day)
        ? form.days.filter((item) => item !== day)
        : [...form.days, day],
    });

  const times = [];
  if (minutes(form.start) < minutes(form.end)) {
    if (!form.every) times.push([form.start, form.end]);
    else
      for (
        let from = form.start;
        minutes(from) + form.every <= minutes(form.end);
        from = addMinutes(from, form.every)
      )
        times.push([from, addMinutes(from, form.every)]);
  }
  const capacity =
    form.capacity === '' ? 0 : Math.max(0, Math.min(1000, Math.floor(Number(form.capacity)) || 0));
  const wanted = form.days.flatMap((day) =>
    times.map(([start, end]) => ({ day, start, end, capacity })),
  );
  const fresh = wanted.filter(
    (item) =>
      !windows.some(
        (old) =>
          old.day === item.day &&
          minutes(item.start) < minutes(old.end) &&
          minutes(old.start) < minutes(item.end),
      ),
  );
  const skipped = wanted.length - fresh.length;
  const preview = !form.days.length
    ? 'Pick at least one day.'
    : !times.length
      ? 'The closing time must be after the opening time, and fit at least one slot.'
      : !fresh.length
        ? 'These times are already in your week.'
        : `Adds ${fresh.length} ${fresh.length === 1 ? 'slot' : 'slots'}: ${dayRange(form.days)}, ${times
            .slice(0, 4)
            .map(([start, end]) => formatRange(start, end))
            .join(
              ', ',
            )}${times.length > 4 ? ` and ${times.length - 4} more` : ''} each day${skipped ? ` (${skipped} already there, skipped)` : ''}.`;

  return (
    <div className="slot-builder" data-testid="slot-builder">
      <div className="slot-builder-days" role="group" aria-label="Days">
        {WEEK_ORDER.map((day) => (
          <Chip key={day} active={form.days.includes(day)} onClick={() => toggle(day)}>
            {WEEKDAYS[day].slice(0, 3)}
          </Chip>
        ))}
      </div>
      <div className="slot-builder-line">
        <span>Open from</span>
        <Select
          label="Opens"
          value={form.start}
          onChange={(value) => set({ start: value })}
          options={START_OPTIONS}
          compact
        />
        <span>to</span>
        <Select
          label="Closes"
          value={form.end}
          onChange={(value) => set({ end: value })}
          options={END_OPTIONS}
          compact
        />
        <span>in</span>
        <Select
          label="Slot length"
          value={form.every}
          onChange={(value) => set({ every: value })}
          options={EVERY.map(([value, label]) => ({ value, label }))}
          compact
        />
        <span>slots, up to</span>
        <span className="slot-builder-cap">
          <input
            type="number"
            min="0"
            inputMode="numeric"
            aria-label="Orders per slot"
            placeholder="no limit"
            value={form.capacity}
            onChange={(event) => set({ capacity: event.target.value })}
            data-testid="builder-capacity"
          />
        </span>
        <span>orders each</span>
      </div>
      <div className="slot-builder-go">
        <p className="muted" data-testid="builder-preview">
          {preview}
        </p>
        <Button
          type="button"
          disabled={!fresh.length}
          onClick={() => {
            onAdd(fresh);
            toast(
              `Added ${fresh.length} ${fresh.length === 1 ? 'slot' : 'slots'}. Save to keep them`,
            );
          }}
          data-testid="builder-add"
        >
          Add to week
        </Button>
      </div>
    </div>
  );
}

// ---- bookings ------------------------------------------------------------------------------------------------------------------
function Bookings() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openSlot, setOpenSlot] = useState('');
  useEffect(() => {
    adminApi.slots
      .schedule(7)
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <FormSkeleton />;
  const today = data.days[0].day;
  const booked = data.days.reduce(
    (sum, day) => sum + day.slots.reduce((inner, slot) => inner + slot.orders.length, 0),
    0,
  );
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="slots-bookings">
      <p className="muted">
        {booked
          ? `${booked} orders booked in the next 7 days.`
          : 'No orders are booked into a slot yet.'}
      </p>
      {data.days.map((day) => (
        <section
          className="card stack slot-bookday"
          key={day.day}
          data-testid={`slots-book-${day.day}`}
        >
          <h2 className="card-title" style={{ marginBottom: 0 }}>
            {dayName(day.day, today)}
            {dayName(day.day, today) !== formatDay(day.day) && (
              <small className="muted">{formatDay(day.day)}</small>
            )}
          </h2>
          {day.closed ? (
            <p className="muted">Day off. No slots.</p>
          ) : !day.slots.length ? (
            <p className="muted">No slots on this day.</p>
          ) : (
            day.slots.map((slot) => {
              const id = `${day.day} ${slot.start}`;
              const full = slot.capacity > 0 && slot.orders.length >= slot.capacity;
              return (
                <div key={id} className="slot-book">
                  <button
                    type="button"
                    className="slot-book-head"
                    aria-expanded={openSlot === id}
                    disabled={!slot.orders.length}
                    onClick={() => setOpenSlot(openSlot === id ? '' : id)}
                  >
                    <b>{formatRange(slot.start, slot.end)}</b>
                    {slot.capacity ? (
                      <span className="slot-bar" aria-hidden="true">
                        <i
                          style={{
                            width: `${Math.min(100, (slot.orders.length / slot.capacity) * 100)}%`,
                          }}
                          className={full ? 'full' : ''}
                        />
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="slot-count">
                      {slot.capacity
                        ? `${slot.orders.length} of ${slot.capacity}`
                        : `${slot.orders.length} booked`}
                      {full && (
                        <>
                          {' '}
                          <Badge tone="warn">Full</Badge>
                        </>
                      )}
                    </span>
                  </button>
                  {openSlot === id && (
                    <ul className="slot-orders">
                      {slot.orders.map((order) => (
                        <li key={order.id}>
                          <b>{order.order_number}</b>
                          <span>
                            {order.customer_name}
                            {order.city ? ` · ${order.city}` : ''}
                          </span>
                          <Badge tone="neutral">{order.status}</Badge>
                          <span className="muted">{formatPrice(order.total)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          )}
        </section>
      ))}
    </div>
  );
}

export default withDetails(AdminSlots);
