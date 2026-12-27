import { useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import FormSection from '../../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../../shared/components/ui/SaveBar.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

const STEPS = [5, 10, 15, 20, 30, 45, 60, 90, 120].map((value) => ({
  value: String(value),
  label:
    value >= 60 && value % 60 === 0
      ? `Every ${value / 60} hour${value > 60 ? 's' : ''}`
      : `Every ${value} minutes`,
}));
const LEAD = [
  [0, 'No notice needed'],
  [60, '1 hour before'],
  [120, '2 hours before'],
  [240, '4 hours before'],
  [720, '12 hours before'],
  [1440, '1 day before'],
].map(([value, label]) => ({ value: String(value), label }));

// How booking works in this store: what people are called, how far ahead, the cancellation rules, reminders.
export default function Rules({ config, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ ...config });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const dirty = JSON.stringify(form) !== JSON.stringify(config);
  const number = (key) => ({
    type: 'number',
    inputMode: 'numeric',
    value: form[key],
    onChange: (event) => set(key, event.target.value === '' ? '' : Number(event.target.value)),
  });

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await adminApi.appointments.saveSettings(form);
      onSaved(out.config);
      toast('Settings saved');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="appointment-rules">
      {error && (
        <Callout tone="danger" title="Could not save">
          {error}
        </Callout>
      )}
      <FormSection
        title="Your people"
        description="Customers choose who they book with, so call them what your customers do."
      >
        <Field
          label="What do you call them?"
          hint="For example Stylist, Technician, Barber or Doctor."
          maxLength={24}
          value={form.providerWord}
          data-testid="rules-word"
          onChange={(event) => set('providerWord', event.target.value)}
        />
        <Field
          label="Message for customers"
          optional
          hint="Where to find you, what to bring. Shown after booking and in emails."
          maxLength={300}
          value={form.placeNote}
          onChange={(event) => set('placeNote', event.target.value)}
        />
      </FormSection>
      <FormSection
        title="Booking times"
        description="How far ahead customers can book and how the start times are offered."
      >
        <Field label="Start times">
          <Select
            label="Start times"
            value={String(form.stepMinutes)}
            onChange={(value) => set('stepMinutes', Number(value))}
            options={STEPS}
          />
        </Field>
        <Field label="Notice needed">
          <Select
            label="Notice needed"
            value={String(form.leadMinutes)}
            onChange={(value) => set('leadMinutes', Number(value))}
            options={LEAD}
          />
        </Field>
        <Field label="Book up to" suffix="days ahead" min="1" max="180" {...number('daysAhead')} />
        <Field
          label="Time zone"
          hint="Where the store is, for example Asia/Karachi."
          value={form.timezone}
          onChange={(event) => set('timezone', event.target.value)}
        />
      </FormSection>
      <FormSection
        title="Cancelling"
        description="Customers can cancel or move a booking themselves up to this long before it starts. After that they are asked to call you, and a cancellation can cost a fee."
      >
        <Field
          label="Free until"
          suffix="hours before"
          min="0"
          max="336"
          {...number('cancelHours')}
          data-testid="rules-cancel-hours"
        />
        <Field
          label="Late cancellation fee"
          suffix="% of the price"
          min="0"
          max="100"
          {...number('lateFeePercent')}
        />
        <Field
          label="Did not come fee"
          suffix="% of the price"
          min="0"
          max="100"
          {...number('noShowFeePercent')}
        />
        <p className="muted" style={{ margin: 0 }}>
          Fees are recorded on the booking so you can collect them. Nothing is charged
          automatically.
        </p>
      </FormSection>
      <FormSection
        title="Your shop"
        description="If you sell only bookings, hide the rest so customers go straight to booking."
      >
        <div className="menu-line">
          <span>Only offer bookings</span>
          <Switch
            label="Only offer bookings"
            checked={!!form.servicesOnly}
            onChange={(value) => set('servicesOnly', value)}
          />
        </div>
        <p className="muted" style={{ margin: 0 }}>
          The home page, catalogue, search, deals and cart are hidden, and the shop opens on Book
          now. Products that are not services can no longer be ordered. Turn it off to sell both.
        </p>
      </FormSection>
      <FormSection
        title="Reminders"
        description="One reminder before each booking, so fewer people forget."
      >
        <div className="menu-line">
          <span>Send a reminder by email</span>
          <Switch
            label="Email reminders"
            checked={!!form.remindEmail}
            onChange={(value) => set('remindEmail', value)}
          />
        </div>
        <div className="menu-line">
          <span>Send a reminder on WhatsApp</span>
          <Switch
            label="WhatsApp reminders"
            checked={!!form.remindWhatsapp}
            onChange={(value) => set('remindWhatsapp', value)}
          />
        </div>
        <p className="muted" style={{ margin: 0 }}>
          WhatsApp reminders go only to customers who agreed to WhatsApp messages, and use your
          WhatsApp credits.
        </p>
        <Field label="Send it" suffix="hours before" min="1" max="168" {...number('remindHours')} />
      </FormSection>
      <SaveBar dirty={dirty} busy={busy} onSave={save} onCancel={() => setForm({ ...config })} />
    </div>
  );
}
