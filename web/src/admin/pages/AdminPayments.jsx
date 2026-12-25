import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';

const MODE_LABEL = { test: 'Test', live: 'Live' };
const formOf = (gw) => ({
  enabled: gw.enabled,
  mode: gw.mode,
  credentials: Object.fromEntries(gw.fields.map((field) => [field.key, field.value ?? ''])),
  settings: Object.fromEntries(gw.settings.map((setting) => [setting.key, setting.value ?? ''])),
});

// Online payments: connect the store's JazzCash account. The service owner switches this on when the store is set up;
// here the store owner adds their own JazzCash details, tries them and turns JazzCash on for shoppers.
export default function AdminPayments() {
  const [gw, setGw] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => {
    adminApi.payments
      .get()
      .then((result) => setGw(result.gateway))
      .catch((failure) => setError(failure.message));
  }, []);
  return (
    <div className="stack" style={{ gap: 16 }} data-testid="payments-page">
      <PageHeader
        title="Payments"
        subtitle="Let shoppers pay online by card, JazzCash wallet or shop voucher."
      />
      <ErrorMessage message={error} />
      {!gw && !error ? (
        <FormSkeleton />
      ) : gw && !gw.available ? (
        <Callout tone="info">Online payments are not part of this store's plan.</Callout>
      ) : gw ? (
        <>
          {!gw.ready && (
            <Callout tone="info" title="Connect your JazzCash account">
              Add the details JazzCash gave you, then turn JazzCash on. Make a small test payment in
              Test mode before you go Live. Until then shoppers only see cash on delivery and bank
              transfer.
            </Callout>
          )}
          <div
            className="card row between"
            style={{ gap: 12, flexWrap: 'wrap' }}
            data-testid="jazzcash-card"
          >
            <div className="stack" style={{ gap: 4 }}>
              <strong>{gw.name}</strong>
              <span className="muted">{gw.blurb}</span>
            </div>
            <div className="row" style={{ gap: 8 }}>
              {gw.ready ? (
                <Badge tone="ok">{MODE_LABEL[gw.mode]} · on</Badge>
              ) : (
                <Badge>{gw.enabled ? 'Details missing' : 'Off'}</Badge>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setOpen(true)}
                data-testid="jazzcash-setup"
              >
                {gw.ready || gw.fields.some((field) => field.set) ? 'Edit' : 'Set up'}
              </Button>
            </div>
          </div>
          <Callout tone="info" title="Addresses for your JazzCash portal">
            Return address (where shoppers come back after paying):
            <br />
            <code data-testid="jazzcash-return">{gw.return_url}</code>
            <br />
            Payment notification (IPN) address, if your JazzCash account has one:
            <br />
            <code data-testid="jazzcash-ipn">
              {gw.ipn_url || 'Save your details first and the address appears here.'}
            </code>
          </Callout>
          {open && <Setup gw={gw} onClose={() => setOpen(false)} onSaved={setGw} />}
        </>
      ) : null}
    </div>
  );
}

function Setup({ gw, onClose, onSaved }) {
  const [form, setForm] = useState(() => formOf(gw));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const currentSave = await adminApi.payments.save(form);
      onSaved(currentSave.gateway);
      toast('JazzCash saved');
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="JazzCash setup"
      variant="drawer"
      footer={
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button loading={busy} onClick={save} data-testid="jazzcash-save">
            Save
          </Button>
        </div>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <ErrorMessage message={error} />
        <div className="row between">
          <span>Offer “Pay online” to shoppers</span>
          <Switch
            checked={form.enabled}
            onChange={(value) => setForm({ ...form, enabled: value })}
            label="Offer pay online"
          />
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <span className="field-label">Mode</span>
          <Segmented
            value={form.mode}
            onChange={(mode) => setForm({ ...form, mode })}
            options={gw.modes.map((mode) => ({ value: mode, label: MODE_LABEL[mode] }))}
          />
          <span className="muted">
            {form.mode === 'test'
              ? 'Test: JazzCash’s sandbox. Use the sandbox details they gave you. No real money moves.'
              : 'Live: real payments.'}
          </span>
        </div>
        {gw.fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            hint={field.help}
            type={field.secret ? 'password' : 'text'}
            autoComplete="off"
            placeholder={field.secret && field.set ? 'Saved. Leave empty to keep it.' : ''}
            value={form.credentials[field.key]}
            onChange={(event) =>
              setForm({
                ...form,
                credentials: { ...form.credentials, [field.key]: event.target.value },
              })
            }
            data-testid={`jazzcash-field-${field.key}`}
          />
        ))}
        {gw.settings.map((setting) => (
          <Field
            key={setting.key}
            label={setting.label}
            hint={setting.help}
            optional
            value={form.settings[setting.key]}
            onChange={(event) =>
              setForm({
                ...form,
                settings: { ...form.settings, [setting.key]: event.target.value },
              })
            }
            data-testid={`jazzcash-setting-${setting.key}`}
          />
        ))}
      </div>
    </Sheet>
  );
}
