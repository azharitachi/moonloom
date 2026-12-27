import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import ImageField from '../appearance/ImageField.jsx';
import Badge from '../ui/Badge.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import { dayShort, range, WEEKDAYS } from '../../../shared/lib/appointments.js';

const EMPTY = {
  name: '',
  title: '',
  bio: '',
  photo: '',
  specialities: [],
  years: '',
  languages: '',
  active: true,
  hours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '10:00', end: '18:00' })),
  services: [],
};

// One person: profile (what customers read when choosing), working hours, the services they do with their own price,
// and time off. Time off is saved straight away; the rest is saved with the button.
export default function ProviderPanel({ open, person, word, services, onClose, onSaved }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [form, setForm] = useState(EMPTY);
  const [speciality, setSpeciality] = useState('');
  const [off, setOff] = useState([]);
  const [block, setBlock] = useState({ from: '', to: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bookable = services.filter((item) => item.bookable);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSpeciality('');
    setBlock({ from: '', to: '', reason: '' });
    setForm(person ? { ...EMPTY, ...person, years: person.years ?? '' } : EMPTY);
    setOff(person?.off || []);
  }, [open, person]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const hoursOf = (weekday) => form.hours.filter((item) => item.weekday === weekday);
  const setHours = (weekday, next) =>
    set('hours', [
      ...form.hours.filter((item) => item.weekday !== weekday),
      ...next.map((item) => ({ ...item, weekday })),
    ]);
  const offered = (productId) => form.services.find((item) => item.productId === productId);
  const toggleService = (productId, value) =>
    set(
      'services',
      value
        ? [...form.services, { productId, price: null, duration: null }]
        : form.services.filter((item) => item.productId !== productId),
    );
  const tweakService = (productId, patch) =>
    set(
      'services',
      form.services.map((item) => (item.productId === productId ? { ...item, ...patch } : item)),
    );
  const addSpeciality = () => {
    const value = speciality.trim();
    if (value && !form.specialities.includes(value) && form.specialities.length < 8)
      set('specialities', [...form.specialities, value]);
    setSpeciality('');
  };

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body = {
        ...form,
        years: form.years === '' ? null : Number(form.years),
        services: form.services.map((item) => ({
          productId: item.productId,
          price: item.price === '' || item.price === null ? null : Number(item.price),
          duration: item.duration === '' || item.duration === null ? null : Number(item.duration),
        })),
      };
      const out = person
        ? await adminApi.appointments.saveProvider(person.id, body)
        : await adminApi.appointments.createProvider(body);
      toast(person ? 'Saved' : `${form.name.trim()} added`);
      onSaved(out);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const addOff = async () => {
    setError('');
    try {
      const out = await adminApi.appointments.addOff(person.id, {
        from: block.from,
        to: block.to || block.from,
        reason: block.reason,
      });
      setOff(out.off);
      setBlock({ from: '', to: '', reason: '' });
      toast('Time off added');
    } catch (failure) {
      setError(failure.message);
    }
  };
  const removeOff = async (id) => {
    try {
      setOff((await adminApi.appointments.removeOff(person.id, id)).off);
    } catch (failure) {
      setError(failure.message);
    }
  };

  const remove = async () => {
    const sure = await confirm({
      title: `Remove ${person.name}?`,
      text: 'If they have bookings in the past they are switched off instead, so the history keeps their name. Upcoming bookings must be cancelled or moved first.',
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!sure) return;
    try {
      const out = await adminApi.appointments.removeProvider(person.id);
      toast(out.removed ? 'Removed' : 'Switched off, their history is kept');
      onSaved(null);
    } catch (failure) {
      setError(failure.message);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title={person ? person.name : `Add a ${word.toLowerCase()}`}
      footer={
        <>
          {person && (
            <Button variant="ghost" onClick={remove} data-testid="provider-remove">
              Remove
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={save}
            loading={busy}
            disabled={!form.name.trim()}
            data-testid="provider-save"
          >
            {person ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <div className="apx-panel" data-testid="provider-panel">
        {error && (
          <Callout tone="danger" title="That did not work">
            {error}
          </Callout>
        )}
        <Field
          label="Name"
          maxLength={80}
          value={form.name}
          data-testid="provider-name"
          onChange={(event) => set('name', event.target.value)}
        />
        <Field
          label="Role"
          optional
          hint="For example Senior colorist. Shown under their name."
          maxLength={80}
          value={form.title}
          data-testid="provider-title"
          onChange={(event) => set('title', event.target.value)}
        />
        <ImageField label="Photo" value={form.photo} onChange={(value) => set('photo', value)} />
        <Field
          label="About them"
          optional
          hint="Why a customer should pick them: their style, training, who they like to work with."
        >
          <textarea
            rows="4"
            maxLength={1200}
            value={form.bio}
            data-testid="provider-bio"
            onChange={(event) => set('bio', event.target.value)}
          />
        </Field>
        <div className="field">
          <span className="field-label">
            Specialities <em className="opt">Optional</em>
          </span>
          <div className="apx-hist">
            {form.specialities.map((item) => (
              <button
                key={item}
                type="button"
                className="apx-chip"
                aria-label={`Remove ${item}`}
                onClick={() =>
                  set(
                    'specialities',
                    form.specialities.filter((entry) => entry !== item),
                  )
                }
              >
                {item} ×
              </button>
            ))}
          </div>
          <input
            placeholder="Type one and press Enter"
            maxLength={40}
            value={speciality}
            data-testid="provider-speciality"
            onChange={(event) => setSpeciality(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addSpeciality();
              }
            }}
            onBlur={addSpeciality}
          />
        </div>
        <Field
          label="Years of experience"
          optional
          type="number"
          min="0"
          max="70"
          value={form.years}
          onChange={(event) => set('years', event.target.value)}
        />
        <Field
          label="Languages"
          optional
          example="Urdu, English"
          maxLength={80}
          value={form.languages}
          onChange={(event) => set('languages', event.target.value)}
        />
        <div className="menu-line">
          <div>
            <strong>Takes bookings</strong>
            <div className="muted">
              Switch off while they are away for good. Their history stays.
            </div>
          </div>
          <Switch
            label="Takes bookings"
            checked={form.active}
            onChange={(value) => set('active', value)}
          />
        </div>

        <div>
          <strong>Working hours</strong>
          <div className="apx-hours" data-testid="provider-hours">
            {[1, 2, 3, 4, 5, 6, 0].map((weekday) => {
              const shifts = hoursOf(weekday);
              return (
                <div className="apx-hours-day" key={weekday}>
                  <span>{WEEKDAYS[weekday]}</span>
                  <div className="apx-shifts">
                    {!shifts.length && <span className="muted">Off</span>}
                    {shifts.map((shift, index) => (
                      <div className="apx-shift" key={`${weekday}-${index}`}>
                        <input
                          type="time"
                          step="300"
                          aria-label={`${WEEKDAYS[weekday]} starts`}
                          value={shift.start}
                          onChange={(event) =>
                            setHours(
                              weekday,
                              shifts.map((entry, at) =>
                                at === index ? { ...entry, start: event.target.value } : entry,
                              ),
                            )
                          }
                        />
                        <span>to</span>
                        <input
                          type="time"
                          step="300"
                          aria-label={`${WEEKDAYS[weekday]} ends`}
                          value={shift.end}
                          onChange={(event) =>
                            setHours(
                              weekday,
                              shifts.map((entry, at) =>
                                at === index ? { ...entry, end: event.target.value } : entry,
                              ),
                            )
                          }
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label="Remove this time"
                          onClick={() =>
                            setHours(
                              weekday,
                              shifts.filter((_, at) => at !== index),
                            )
                          }
                        >
                          ×
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setHours(weekday, [
                          ...shifts,
                          shifts.length
                            ? { start: '16:00', end: '20:00' }
                            : { start: '10:00', end: '18:00' },
                        ])
                      }
                    >
                      {shifts.length ? 'Add another time' : 'Add hours'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <strong>Services they do</strong>
          <p className="muted" style={{ margin: '2px 0 6px' }}>
            Leave the price and time empty to use the service's own. Fill them in when this person
            charges or takes differently.
          </p>
          {!bookable.length && (
            <Callout tone="warn" title="No services to book yet">
              Mark products as bookable on the Services tab first.
            </Callout>
          )}
          {bookable.map((service) => {
            const mine = offered(service.id);
            return (
              <div className="apx-svc-row" key={service.id} data-testid={`svc-${service.name}`}>
                <div className="menu-line">
                  <span>
                    {service.name}
                    <br />
                    <small className="muted">
                      {formatPrice(service.price)} · {service.duration} min
                    </small>
                  </span>
                  <Switch
                    label={`Does ${service.name}`}
                    checked={!!mine}
                    onChange={(value) => toggleService(service.id, value)}
                  />
                </div>
                {mine && (
                  <>
                    <input
                      type="number"
                      min="0"
                      placeholder="Own price"
                      aria-label={`${service.name} price`}
                      value={mine.price ?? ''}
                      data-testid={`svc-price-${service.name}`}
                      onChange={(event) => tweakService(service.id, { price: event.target.value })}
                    />
                    <input
                      type="number"
                      min="5"
                      step="5"
                      placeholder="Own minutes"
                      aria-label={`${service.name} minutes`}
                      value={mine.duration ?? ''}
                      onChange={(event) =>
                        tweakService(service.id, { duration: event.target.value })
                      }
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>

        {person ? (
          <div>
            <strong>Time off</strong>
            <p className="muted" style={{ margin: '2px 0 6px' }}>
              Holidays, sick days and appointments elsewhere. Customers cannot book these days.
            </p>
            {off.map((item) => (
              <div className="menu-line" key={item.id} style={{ padding: '4px 0' }}>
                <span>
                  {dayShort(item.day)}
                  {item.start === '00:00' && item.end === '24:00'
                    ? ' · all day'
                    : ` · ${range(item.start, item.end)}`}
                  {item.reason ? ` · ${item.reason}` : ''}
                </span>
                <Button variant="ghost" size="sm" onClick={() => removeOff(item.id)}>
                  Remove
                </Button>
              </div>
            ))}
            <div className="apx-filters" style={{ marginTop: 8 }}>
              <Field
                label="From"
                type="date"
                value={block.from}
                data-testid="off-from"
                onChange={(event) => setBlock({ ...block, from: event.target.value })}
              />
              <Field
                label="To"
                optional
                type="date"
                value={block.to}
                onChange={(event) => setBlock({ ...block, to: event.target.value })}
              />
              <Field
                label="Reason"
                optional
                maxLength={100}
                value={block.reason}
                onChange={(event) => setBlock({ ...block, reason: event.target.value })}
              />
              <Button variant="soft" onClick={addOff} disabled={!block.from} data-testid="off-add">
                Block these days
              </Button>
            </div>
          </div>
        ) : (
          <Badge tone="neutral">Time off can be added once they are saved</Badge>
        )}
      </div>
    </Sheet>
  );
}
