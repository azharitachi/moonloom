import { useEffect, useRef, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import EmailChoices from '../components/EmailChoices.jsx';
import ClearDataSheet from '../components/ClearDataSheet.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection, {
  MoreDetails,
  useDetails,
  withDetails,
} from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { LIMITS as limits } from '../../shared/lib/limits.js';

function AdminSettings() {
  const { reveal } = useDetails();
  const [form, setForm] = useState(null);
  const saved = useRef('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const toast = useToast();
  useEffect(() => {
    adminApi
      .settings()
      .then((result) => {
        saved.current = JSON.stringify(result.settings);
        setForm(result.settings);
      })
      .catch((failure) => setError(failure.message));
  }, []);
  if (!form)
    return error ? (
      <ErrorMessage message={error} />
    ) : (
      <>
        <PageHeader
          title="Settings"
          subtitle="How you charge for delivery and how customers reach you. The store name, logo and colours are under Appearance."
        />
        <FormSkeleton fields={6} />
      </>
    );
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const dirty = JSON.stringify(form) !== saved.current;
  const fee = Number(form.shipping_fee) || 0;
  const free = Number(form.free_shipping_over) || 0;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const next = (await adminApi.saveSettings(form)).settings;
      saved.current = JSON.stringify(next);
      setForm(next);
      toast('Settings saved');
    } catch (err) {
      setError(err.message);
      reveal();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="How you charge for delivery and how customers reach you. The store name, logo and colours are under Appearance."
      />
      <form className="stack admin-form" style={{ gap: 16 }} onSubmit={submit}>
        <ErrorMessage message={error} />
        <FormSection
          title="Delivery"
          description="What customers pay to receive an order, and when delivery becomes free."
        >
          <div className="row-2">
            <Field
              label="Delivery fee"
              max={limits.shippingFee}
              prefix="Rs."
              type="number"
              inputMode="numeric"
              min="0"
              value={form.shipping_fee}
              onChange={set('shipping_fee')}
              hint="Added to every order. Enter 0 for free delivery on everything."
              example="250"
            />
            <Field
              label="Free delivery above"
              max={limits.freeShippingOver}
              prefix="Rs."
              type="number"
              inputMode="numeric"
              min="0"
              value={form.free_shipping_over}
              onChange={set('free_shipping_over')}
              hint="Orders over this amount pay no delivery fee. Shoppers see a progress bar toward it in the cart."
              example="5000"
            />
          </div>
          <Callout tone="tip" title="What shoppers will see">
            {fee === 0
              ? 'Delivery is free on every order.'
              : free > 0
                ? `Delivery is ${formatPrice(fee)}, and free for orders above ${formatPrice(free)}.`
                : `Delivery is always ${formatPrice(fee)}. Set “Free delivery above” to reward bigger baskets.`}
          </Callout>
        </FormSection>
        <MoreDetails hint="Optional. The store works without these." />
        <FormSection
          optional
          title="Returns"
          summary={Number(form.return_days) > 0 ? `${form.return_days} days` : 'Online returns off'}
          description="How long after delivery a logged-in customer can ask to return items from My Account."
        >
          <Field
            label="Return period"
            max={365}
            suffix="days"
            type="number"
            inputMode="numeric"
            min="0"
            value={form.return_days}
            onChange={set('return_days')}
            hint="Enter 0 to switch online returns off. You can still mark any delivered order as returned yourself."
            example="7"
          />
        </FormSection>
        <FormSection
          optional
          title="Contact"
          summary={form.whatsapp ? `WhatsApp ${form.whatsapp}` : 'No WhatsApp number'}
          description="Where customers can reach you about an order."
        >
          <Field
            label="WhatsApp number"
            maxLength={limits.whatsapp.max}
            optional
            phone="international"
            placeholder="+92 300 1234567"
            value={form.whatsapp}
            onChange={set('whatsapp')}
            hint="Shown on the order confirmation page as a “Chat on WhatsApp” button. Digits only, starting with the country code (no + or spaces)."
            example="923001234567"
          />
        </FormSection>
        <FormSection
          optional
          title="Bank transfer"
          summary={
            form.bank_name
              ? `${form.bank_name}${form.bank_title ? `, ${form.bank_title}` : ''}`
              : 'Not set'
          }
          description="Shown to shoppers who choose bank transfer: at checkout, on their order page and in their order email."
        >
          <div className="row-2">
            <Field
              label="Bank name"
              maxLength={80}
              optional
              value={form.bank_name}
              onChange={set('bank_name')}
              example="Meezan Bank"
            />
            <Field
              label="Account title"
              maxLength={80}
              optional
              value={form.bank_title}
              onChange={set('bank_title')}
              example="Moonloom Traders"
            />
          </div>
          <div className="row-2">
            <Field
              label="Account number"
              maxLength={40}
              optional
              value={form.bank_number}
              onChange={set('bank_number')}
              example="0123456789012"
            />
            <Field
              label="IBAN"
              maxLength={40}
              optional
              value={form.bank_iban}
              onChange={set('bank_iban')}
              example="PK36MEZN0001230123456789"
            />
          </div>
          <Field
            label="Branch"
            maxLength={80}
            optional
            value={form.bank_branch}
            onChange={set('bank_branch')}
            example="Gulberg, Lahore"
          />
          <Field
            label="Other ways to pay"
            maxLength={300}
            optional
            value={form.bank_other}
            onChange={set('bank_other')}
            hint="For example an Easypaisa or JazzCash number."
            example="Easypaisa 0300 1234567 (Moonloom Traders)"
          />
          <div className="row-2">
            <Field
              label="Send the receipt to: WhatsApp"
              maxLength={limits.whatsapp.max}
              optional
              phone="international"
              placeholder="+92 300 1234567"
              value={form.receipt_whatsapp}
              onChange={set('receipt_whatsapp')}
              hint="Leave empty to use the WhatsApp number under Contact."
              example="923001234567"
            />
            <Field
              label="Send the receipt to: email"
              type="email"
              maxLength={120}
              optional
              value={form.receipt_email}
              onChange={set('receipt_email')}
              example="payments@yourstore.pk"
            />
          </div>
          <Callout tone="tip" title="What shoppers will see">
            {form.bank_number || form.bank_iban || form.bank_other
              ? 'Your account details with copy buttons, the amount and their order number as the reference, and a button to send the receipt on WhatsApp. They can also upload a photo of the receipt.'
              : 'Nothing yet. Shoppers are told you will message them the details. Add an account number, IBAN or other way to pay to show them here.'}
          </Callout>
        </FormSection>
        <SaveBar
          dirty={dirty}
          busy={busy}
          label="Save settings"
          onCancel={dirty ? () => setForm(JSON.parse(saved.current)) : undefined}
        />
      </form>
      <div className="stack admin-form" style={{ marginTop: 16 }}>
        <EmailChoices />
      </div>
      <section className="danger-card" data-testid="danger-zone">
        <h2>Danger zone</h2>
        <p>
          Delete every product, order, customer, staff login and stock record, and start again with
          an empty shop. Your admin login, store look and settings stay.
        </p>
        <Button variant="danger" onClick={() => setClearing(true)} data-testid="clear-open">
          Clear all store data
        </Button>
      </section>
      <ClearDataSheet open={clearing} onClose={() => setClearing(false)} />
    </>
  );
}

export default withDetails(AdminSettings);
