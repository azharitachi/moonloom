import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection, { MoreDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';

const pick = (data) => ({
  rate: String(data.rate),
  includes: !!data.includes,
  taxShipping: !!data.taxShipping,
  registrationNo: data.registrationNo || '',
  businessName: data.businessName || '',
});

// Federal or provincial sales tax: the rate, how prices carry it and the registration shown on receipts.
// Which tax (and which province) the store charges was chosen when it was set up.
function AdminTax() {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const take = (payload) => {
    setData(payload);
    if (payload.mode !== 'none') {
      setForm(pick(payload));
      setSaved(pick(payload));
    }
  };
  useEffect(() => {
    adminApi.tax
      .get()
      .then(take)
      .catch((failure) => setError(failure.message));
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <FormSkeleton />;
  if (data.mode === 'none')
    return (
      <div className="stack" style={{ gap: 16 }} data-testid="tax-page">
        <PageHeader title="Sales tax" subtitle="Tax shown on orders, receipts and reports." />
        <Callout tone="info">Sales tax is not turned on for this store.</Callout>
      </div>
    );
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.value });
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      take(await adminApi.tax.save({ ...form, rate: Number(form.rate) }));
      toast('Sales tax saved');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const { last30 } = data;
  const rate = Number(form.rate) || 0;
  const sample = form.includes ? 1000 : 1000 + Math.round((1000 * rate) / 100);
  const sampleTax = form.includes
    ? Math.round((1000 * rate) / (100 + rate))
    : Math.round((1000 * rate) / 100);
  return (
    <div className="stack" style={{ gap: 18 }} data-testid="tax-page">
      <PageHeader title="Sales tax" subtitle={`${data.label} · collected for ${data.authority}`} />
      <ErrorMessage message={error} />
      <Callout tone="info">
        {data.mode === 'provincial'
          ? `This store charges provincial sales tax (${data.provinceName}). The province was chosen when the store was set up; ask support to change it.`
          : 'This store charges federal sales tax on goods. Ask support to change it.'}{' '}
        The standard rate is {data.standardRate}%. Rates change with each Finance Act, so confirm
        the current rate with {data.authority}.
      </Callout>
      <FormSection
        title="Last 30 days"
        description="Tax on orders that were not cancelled or returned."
      >
        <div className="row" style={{ gap: 24, flexWrap: 'wrap' }} data-testid="tax-last30">
          <div>
            <div className="muted">Orders</div>
            <strong>{last30.orders}</strong>
          </div>
          <div>
            <div className="muted">Sales</div>
            <strong>{formatPrice(last30.sales)}</strong>
          </div>
          <div>
            <div className="muted">Tax collected</div>
            <strong data-testid="tax-collected">{formatPrice(last30.tax)}</strong>
          </div>
        </div>
        <Link to="/admin/reports?r=tax">
          <Button type="button" variant="ghost">
            Open the tax report
          </Button>
        </Link>
      </FormSection>
      <FormSection
        title="Rate"
        description="Applied to every product unless the product has its own rate."
      >
        <Field
          label="Rate (%)"
          type="number"
          min="0"
          max="50"
          step="0.01"
          inputMode="decimal"
          value={form.rate}
          onChange={set('rate')}
          data-testid="tax-rate"
        />
        {Number(form.rate) !== data.standardRate && (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setForm({ ...form, rate: String(data.standardRate) })}
          >
            Use the standard rate ({data.standardRate}%)
          </Button>
        )}
        <p className="muted">
          A Rs. {formatPrice(sample).replace('Rs.', '').trim()} bill includes{' '}
          {formatPrice(sampleTax)} of tax.
        </p>
      </FormSection>
      <FormSection
        title="How prices carry tax"
        description="Changing this affects new orders only. Orders already placed keep the tax they were charged."
      >
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <span>
            {form.includes
              ? 'Prices already include tax (the tax is shown, not added)'
              : 'Tax is added to the price at checkout'}
          </span>
          <Switch
            checked={form.includes}
            onChange={(value) => setForm({ ...form, includes: value })}
            label="Prices include tax"
            data-testid="tax-includes"
          />
        </div>
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <span>Charge tax on delivery too</span>
          <Switch
            checked={form.taxShipping}
            onChange={(value) => setForm({ ...form, taxShipping: value })}
            label="Tax on delivery"
            data-testid="tax-shipping"
          />
        </div>
      </FormSection>
      <MoreDetails hint="Optional. Tax works without these." />
      <FormSection
        optional
        title="Receipts"
        summary={form.registrationNo ? `Registration ${form.registrationNo}` : 'Not set'}
        description="Shown at the top of till receipts, so customers can see you are registered."
      >
        <Field
          label="Registration number (NTN / STRN)"
          value={form.registrationNo}
          onChange={set('registrationNo')}
          maxLength={40}
          data-testid="tax-regno"
        />
        <Field
          label="Business name on receipts"
          value={form.businessName}
          onChange={set('businessName')}
          maxLength={120}
        />
      </FormSection>
      <SaveBar dirty={dirty} busy={busy} onSave={save} onCancel={() => setForm(saved)} />
    </div>
  );
}

export default withDetails(AdminTax);
