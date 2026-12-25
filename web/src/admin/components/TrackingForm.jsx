import { useState } from 'react';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';

const OTHER = '__other';

// Courier + tracking number (+ link for a courier that is not in the list). Used when shipping an order and when fixing tracking later.
// onSave(tracking | null, { notify }) · onSkip (only when shipping): ship without any tracking.
export default function TrackingForm({
  carriers,
  initial,
  saving,
  saveLabel,
  onSave,
  onSkip,
  askNotify,
}) {
  const known = (carrier) => carriers.some((currentCarrier) => currentCarrier.name === carrier);
  const [pick, setPick] = useState(
    initial?.carrier
      ? known(initial.carrier)
        ? initial.carrier
        : OTHER
      : carriers[0]?.name || OTHER,
  );
  const [name, setName] = useState(
    initial?.carrier && !known(initial.carrier) ? initial.carrier : '',
  );
  const [number, setNumber] = useState(initial?.tracking_number || '');
  const [url, setUrl] = useState(
    initial?.tracking_url && !known(initial?.carrier) ? initial.tracking_url : '',
  );
  const [notify, setNotify] = useState(true);
  const custom = pick === OTHER;
  const options = [
    ...carriers.map((carrier) => ({ value: carrier.name, label: carrier.name })),
    { value: OTHER, label: 'Other courier…' },
  ];
  const submit = (event) => {
    event.preventDefault();
    onSave(
      number.trim() || url.trim()
        ? { carrier: custom ? name : pick, number, url: custom ? url : '' }
        : null,
      { notify },
    );
  };
  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={submit}>
      <div className="field">
        <span className="field-label">Courier</span>
        <Select value={pick} onChange={setPick} options={options} label="Courier" />
      </div>
      {custom && (
        <Field
          label="Courier name"
          maxLength={60}
          example="Rider Express"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      )}
      <Field
        label="Tracking number"
        maxLength={80}
        optional
        example="779012345678"
        value={number}
        onChange={(event) => setNumber(event.target.value.replace(/\s/g, ''))}
        hint="The customer sees it in their account and in the “shipped” email."
      />
      {custom && (
        <Field
          label="Tracking link"
          optional
          maxLength={500}
          type="url"
          example="https://courier.com/track/{tracking_number}"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          hint="Paste the courier’s tracking page. Write {tracking_number} where the number goes and it is filled in for you."
        />
      )}
      {askNotify && (
        <label className="row between">
          <span>
            <strong>Email the customer</strong>
            <br />
            <span className="muted">Sends a “Track your parcel” email with these details.</span>
          </span>
          <Switch checked={notify} onChange={setNotify} label="Email the customer" />
        </label>
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button type="submit" loading={saving}>
          {saveLabel}
        </Button>
        {onSkip && (
          <Button type="button" variant="ghost" onClick={onSkip} disabled={saving}>
            Ship without tracking
          </Button>
        )}
      </div>
    </form>
  );
}
