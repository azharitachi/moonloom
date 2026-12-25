import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import { useSite } from '../../../shared/hooks/useSettings.js';
import FormSection from '../../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../../shared/components/ui/SaveBar.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';

export default function PreferencesTab({ prefs: initial, onChanged }) {
  const { options } = useSite();
  const [item, setItem] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  const set = (patch) => setItem((previous) => ({ ...previous, ...patch }));
  const dirty = JSON.stringify(item) !== JSON.stringify(initial);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await accountApi.savePrefs(item);
      toast('Preferences saved');
      onChanged();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  function Row({ title, text, k: key }) {
    return (
      <div className="row between">
        <div>
          <strong>{title}</strong>
          <span className="muted small" style={{ display: 'block' }}>
            {text}
          </span>
        </div>
        <Switch label={title} checked={item[key]} onChange={(value) => set({ [key]: value })} />
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="stack" style={{ gap: 14 }}>
        <FormSection
          title="Contact"
          description="How we reach you about your orders, and what we may tell you about."
        >
          <Segmented
            value={item.contact}
            onChange={(value) => set({ contact: value })}
            options={[
              { value: 'whatsapp', label: 'WhatsApp' },
              { value: 'sms', label: 'SMS' },
              { value: 'email', label: 'Email' },
            ]}
          />
          <Row k="notify_orders" title="Order updates" text="Confirmation and delivery news" />
          <Row k="notify_offers" title="Offers & new arrivals" text="Occasional, never spam" />
        </FormSection>
        <FormSection title="Checkout" description="Filled in for you at checkout.">
          <div>
            <span className="field-label">Preferred payment</span>
            <Segmented
              value={item.payment}
              onChange={(value) => set({ payment: value })}
              options={[
                { value: 'cod', label: 'Cash on delivery' },
                { value: 'bank_transfer', label: 'Bank transfer' },
              ]}
            />
          </div>
          <div className="row-2">
            <Field
              label={`Usual ${options.option1.toLowerCase()}`}
              value={item.size}
              maxLength={20}
              onChange={(event) => set({ size: event.target.value })}
              placeholder="e.g. M"
            />
            <Field
              label={`Favourite ${options.option2.toLowerCase()}`}
              value={item.color}
              maxLength={30}
              onChange={(event) => set({ color: event.target.value })}
              placeholder="e.g. Rose"
            />
          </div>
        </FormSection>
        <FormSection title="Browsing" description="How product lists look when you shop.">
          <div>
            <span className="field-label">Product list view</span>
            <Segmented
              value={item.default_view}
              onChange={(value) => set({ default_view: value })}
              options={[
                { value: '', label: 'Store default' },
                { value: 'grid', label: 'Grid' },
                { value: 'list', label: 'List' },
              ]}
            />
          </div>
        </FormSection>
      </div>
      <ErrorMessage message={error} />
      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={save}
        label="Save preferences"
        onCancel={dirty ? () => setItem(initial) : undefined}
      />
    </div>
  );
}
