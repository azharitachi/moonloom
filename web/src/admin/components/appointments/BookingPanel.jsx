import { useEffect, useMemo, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import {
  dayShort,
  hoursText,
  timeText,
  weekdayShort,
  dayNumberOf,
} from '../../../shared/lib/appointments.js';

// Book for someone who phoned or walked in. The store may book at any free time, with no notice period, and an email is optional.
export default function BookingPanel({ open, onClose, config, preset, onBooked }) {
  const toast = useToast();
  const word = config.providerWord;
  const [services, setServices] = useState([]);
  const [people, setPeople] = useState([]);
  const [productId, setProductId] = useState('');
  const [providerId, setProviderId] = useState('');
  const [times, setTimes] = useState(null);
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [customer, setCustomer] = useState({ name: '', phone: '', email: '' });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setNote('');
    setCustomer({ name: '', phone: '', email: '' });
    setTimes(null);
    setStart('');
    setDay(preset?.day || '');
    setProviderId(preset?.providerId || '');
    setProductId('');
    Promise.all([adminApi.appointments.services(), adminApi.appointments.providers()])
      .then(([serviceList, personList]) => {
        setServices(serviceList.items.filter((item) => item.bookable && item.active));
        setPeople(personList.items.filter((item) => item.active));
      })
      .catch((failure) => setError(failure.message));
  }, [open, preset]);

  const offers = useMemo(
    () => people.filter((person) => person.services.some((item) => item.productId === productId)),
    [people, productId],
  );
  useEffect(() => {
    if (providerId && productId && !offers.some((person) => person.id === providerId))
      setProviderId('');
  }, [offers, providerId, productId]);

  useEffect(() => {
    setTimes(null);
    setStart('');
    if (!providerId || !productId) return;
    adminApi.appointments
      .times({ providerId, productId })
      .then((result) => {
        setTimes(result);
        const days = result.days.filter((item) => item.slots.length);
        setDay((current) =>
          days.some((item) => item.day === current) ? current : days[0]?.day || '',
        );
      })
      .catch((failure) => setError(failure.message));
  }, [providerId, productId]);

  const slots = times?.days.find((item) => item.day === day)?.slots || [];
  const service = services.find((item) => item.id === productId);
  const ready =
    productId && providerId && day && start && customer.name.trim() && customer.phone.trim();

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await adminApi.appointments.book({
        productId,
        providerId,
        day,
        start,
        note,
        customer,
      });
      toast(`Booked ${customer.name.trim()}`);
      onBooked(out);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title="New booking"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!ready} data-testid="booking-save">
            Book
          </Button>
        </>
      }
    >
      <div className="apx-panel" data-testid="booking-panel">
        {error && (
          <Callout tone="danger" title="Could not book">
            {error}
          </Callout>
        )}
        <Field label="Service">
          <Select
            label="Service"
            value={productId}
            onChange={setProductId}
            placeholder="Choose a service"
            options={services.map((item) => ({
              value: item.id,
              label: `${item.name} · ${hoursText(item.duration)}`,
            }))}
          />
        </Field>
        <Field label={word}>
          <Select
            label={word}
            value={providerId}
            onChange={setProviderId}
            placeholder={productId ? `Choose ${word.toLowerCase()}` : 'Choose a service first'}
            disabled={!productId}
            options={offers.map((person) => ({
              value: person.id,
              label: person.name,
            }))}
          />
        </Field>
        {times && (
          <>
            <div className="field">
              <span className="field-label">Day</span>
              <div className="apx-daystrip" data-testid="booking-days">
                {times.days.map((item) => (
                  <button
                    key={item.day}
                    type="button"
                    className="apx-chip"
                    aria-pressed={item.day === day}
                    disabled={!item.slots.length}
                    onClick={() => {
                      setDay(item.day);
                      setStart('');
                    }}
                  >
                    {weekdayShort(item.day)}
                    <br />
                    {dayNumberOf(item.day)}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Time{day ? ` · ${dayShort(day)}` : ''}</span>
              {slots.length ? (
                <div className="apx-times" data-testid="booking-times">
                  {slots.map((slot) => (
                    <button
                      key={slot.start}
                      type="button"
                      className="apx-chip"
                      aria-pressed={slot.start === start}
                      onClick={() => setStart(slot.start)}
                    >
                      {timeText(slot.start)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted" style={{ margin: 0 }}>
                  Nothing is free on this day.
                </p>
              )}
            </div>
          </>
        )}
        {times && service && (
          <div className="apx-sum">
            <h3>{formatPrice(times.price)}</h3>
            <p>{hoursText(times.duration)}</p>
          </div>
        )}
        <Field
          label="Customer name"
          value={customer.name}
          maxLength={100}
          data-testid="booking-name"
          onChange={(event) => setCustomer({ ...customer, name: event.target.value })}
        />
        <Field
          label="Phone"
          phone
          value={customer.phone}
          data-testid="booking-phone"
          onChange={(event) => setCustomer({ ...customer, phone: event.target.value })}
        />
        <Field
          label="Email"
          optional
          type="email"
          hint="Send them the booking by email."
          value={customer.email}
          onChange={(event) => setCustomer({ ...customer, email: event.target.value })}
        />
        <Field
          label="Note"
          optional
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <p className="muted" style={{ margin: 0 }}>
          The customer pays at the store.
        </p>
      </div>
    </Sheet>
  );
}
