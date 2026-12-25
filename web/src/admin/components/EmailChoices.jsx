import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import FormSection from '../../shared/components/ui/FormSection.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useAccess } from '../hooks/useAccess.jsx';

// Which emails the store sends, one switch per event. The wording and design stay under Admin → Email.
// These two are never switched off: without them a person cannot get into their account.
const ALWAYS = ['password_reset', 'staff_invite'];
const GROUPS = [
  [
    'Orders',
    [
      'order_placed',
      'status_confirmed',
      'status_shipped',
      'tracking_update',
      'status_delivered',
      'status_cancelled',
    ],
  ],
  ['Returns', ['return_requested', 'return_approved', 'return_rejected', 'return_received']],
  ['Account', ['welcome']],
  ['Upcoming products', ['product_available', 'product_restocked', 'product_price_announced']],
];

export default function EmailChoices() {
  const { can } = useAccess();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();
  const allowed = can('email.edit');
  useEffect(() => {
    if (allowed)
      adminApi.email
        .get()
        .then(setData)
        .catch((failure) => setError(failure.message));
  }, [allowed]);
  if (!allowed) return null;
  if (!data) return error ? <ErrorMessage message={error} /> : null;
  const { config, meta } = data;

  // saved the moment a switch is used: the full email settings are read again first, so nothing else in them is overwritten
  const save = async (change, done) => {
    setBusy(done);
    setError('');
    try {
      const fresh = (await adminApi.email.get()).config;
      const next = change(fresh);
      const saved = (await adminApi.email.save(next)).config;
      setData({ ...data, config: saved });
      toast(done);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  const flip = (key, on) =>
    save(
      (current) => ({
        ...current,
        templates: { ...current.templates, [key]: { ...current.templates[key], enabled: on } },
      }),
      `${meta[key].label} email ${on ? 'on' : 'off'}`,
    );

  return (
    <FormSection
      id="email-choices"
      title="Emails to customers"
      description="Choose which events send an email. The wording and design of each one are under Email."
    >
      <div className="asec-row">
        <span>
          <b>Send emails</b>
          <small>
            Switch off to stop every email below. Password links and staff invitations are always
            sent.
          </small>
        </span>
        <Switch
          label="Send emails"
          checked={config.enabled}
          onChange={(on) =>
            save((current) => ({ ...current, enabled: on }), `Emails ${on ? 'on' : 'off'}`)
          }
        />
      </div>
      <ErrorMessage message={error} />
      {GROUPS.map(([title, keys]) => (
        <fieldset
          key={title}
          className="perm-area"
          disabled={!config.enabled || !!busy}
          data-group={title}
        >
          <legend>{title}</legend>
          {keys
            .filter((key) => meta[key] && !ALWAYS.includes(key))
            .map((key) => (
              <div key={key} className="row between perm-row">
                <span>
                  {meta[key].label}
                  <small className="muted" style={{ display: 'block' }}>
                    {meta[key].when}
                  </small>
                </span>
                <Switch
                  label={`${meta[key].label} email`}
                  checked={!!config.templates[key]?.enabled}
                  onChange={(on) => flip(key, on)}
                />
              </div>
            ))}
        </fieldset>
      ))}
    </FormSection>
  );
}
