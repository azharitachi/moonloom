import { lazy, Suspense, useState } from 'react';
import FoldedFields from '../../../shared/components/ui/FoldedFields.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useSettings } from '../../../shared/hooks/useSettings.js';

const LocationPicker = lazy(() => import('../../../shared/components/checkout/LocationPicker.jsx'));
const EMPTY = {
  name: '',
  address: '',
  city: '',
  phone: '',
  email: '',
  hours: '',
  lat: '',
  lng: '',
  delivers: true,
  pickup: true,
  radius_km: 0,
  delivery_fee: '',
  is_active: true,
};

// Add or change one branch. The pin on the map is what "nearest" is measured from.
export default function BranchForm({ initial, first, onSave, onCancel }) {
  const [form, setForm] = useState(
    initial
      ? {
          ...EMPTY,
          ...initial,
          delivery_fee: initial.delivery_fee ?? '',
          phone: initial.phone || '',
          email: initial.email || '',
          hours: initial.hours || '',
          city: initial.city || '',
        }
      : EMPTY,
  );
  const { warehouses } = useSettings();
  const [takeStock, setTakeStock] = useState(!!first);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));
  const has =
    form.lat !== '' &&
    form.lng !== '' &&
    Number.isFinite(Number(form.lat)) &&
    Number.isFinite(Number(form.lng));

  const locate = () =>
    navigator.geolocation?.getCurrentPosition(
      (item) =>
        set({ lat: +item.coords.latitude.toFixed(6), lng: +item.coords.longitude.toFixed(6) }),
      () => setError('Could not get your location. Tap the map instead.'),
    );
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({
        ...form,
        lat: form.lat === '' ? '' : Number(form.lat),
        lng: form.lng === '' ? '' : Number(form.lng),
        radius_km: Number(form.radius_km) || 0,
        delivery_fee: form.delivery_fee === '' ? null : Number(form.delivery_fee),
        takeStock: !initial && takeStock,
      });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="form-grid" style={{ gap: 18 }} onSubmit={submit}>
      <Field
        label="Branch name"
        maxLength={80}
        required
        value={form.name}
        onChange={(event) => set({ name: event.target.value })}
        example="Gulberg branch"
        autoFocus
      />
      <Field
        label="Street address"
        maxLength={300}
        required
        value={form.address}
        onChange={(event) => set({ address: event.target.value })}
      />
      <Field
        label="City"
        maxLength={80}
        optional
        value={form.city}
        onChange={(event) => set({ city: event.target.value })}
      />
      <div className="stack" style={{ gap: 8 }}>
        <b>Where is it on the map?</b>
        <span className="muted">
          Tap the map to drop the pin on the shop door. Orders go to the branch whose pin is nearest
          to the customer.
        </span>
        <Suspense fallback={<p className="muted">Loading map…</p>}>
          <LocationPicker
            lat={has ? Number(form.lat) : null}
            lng={has ? Number(form.lng) : null}
            onChange={(lat, lng) => set({ lat, lng })}
            radiusKm={form.delivers ? Number(form.radius_km) || 0 : 0}
            height={280}
          />
        </Suspense>
        <div className="row" style={{ gap: 8 }}>
          <Field
            label="Latitude"
            type="number"
            step="any"
            required
            value={form.lat}
            onChange={(event) => set({ lat: event.target.value })}
          />
          <Field
            label="Longitude"
            type="number"
            step="any"
            required
            value={form.lng}
            onChange={(event) => set({ lng: event.target.value })}
          />
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={locate}>
          Use my current location
        </Button>
      </div>
      <div className="asec-row">
        <span>
          <b>Delivers orders</b>
          <small>Customers near this branch can have orders sent from here.</small>
        </span>
        <Switch
          label="Delivers orders"
          checked={form.delivers}
          onChange={(value) => set({ delivers: value })}
        />
      </div>
      <div className="asec-row">
        <span>
          <b>Pickup</b>
          <small>Customers can collect their order at this branch.</small>
        </span>
        <Switch label="Pickup" checked={form.pickup} onChange={(value) => set({ pickup: value })} />
      </div>
      <FoldedFields
        title="Contact and opening hours"
        summary={
          [form.phone, form.hours].filter(Boolean).join(' · ') || 'Phone, email for orders, hours'
        }
        open={!!error}
      >
        <Field
          label="Phone"
          phone
          maxLength={30}
          optional
          value={form.phone}
          onChange={(event) => set({ phone: event.target.value })}
          hint="Shown to customers who pick up here."
        />
        <Field
          label="Email for new orders"
          type="email"
          maxLength={120}
          optional
          value={form.email}
          onChange={(event) => set({ email: event.target.value })}
          hint="We email this address every time an order is assigned to this branch."
        />
        <Field
          label="Opening hours"
          maxLength={200}
          optional
          value={form.hours}
          onChange={(event) => set({ hours: event.target.value })}
          example="Mon–Sat 9am–10pm"
        />
      </FoldedFields>
      {form.delivers && (
        <FoldedFields
          title="Delivery distance and fee"
          summary={`${Number(form.radius_km) ? `Up to ${form.radius_km} km` : 'No distance limit'} · ${form.delivery_fee === '' || form.delivery_fee == null ? "store's usual fee" : `Rs. ${form.delivery_fee}`}`}
          open={!!error}
        >
          <Field
            label="Delivery distance"
            type="number"
            min="0"
            step="any"
            suffix="km"
            value={form.radius_km}
            onChange={(event) => set({ radius_km: event.target.value })}
            hint="How far from the branch it delivers. 0 means no limit."
          />
          <Field
            label="Delivery fee for this branch"
            type="number"
            min="0"
            prefix="Rs."
            optional
            value={form.delivery_fee}
            onChange={(event) => set({ delivery_fee: event.target.value })}
            hint="Leave empty to use the store's usual delivery fee."
          />
        </FoldedFields>
      )}
      <FoldedFields
        title="Status"
        summary={form.is_active ? 'Open for orders' : 'Paused'}
        open={!!error}
      >
        <div className="asec-row">
          <span>
            <b>Open for orders</b>
            <small>Turn off to pause this branch. Its stock stops counting in the shop.</small>
          </span>
          <Switch
            label="Open for orders"
            checked={form.is_active}
            onChange={(value) => set({ is_active: value })}
          />
        </div>
      </FoldedFields>
      {!initial && first && (
        <label className="check card">
          <input
            type="checkbox"
            checked={takeStock}
            onChange={(event) => setTakeStock(event.target.checked)}
          />{' '}
          Start this branch with the stock the products show now
        </label>
      )}
      {!initial && first && takeStock && warehouses && (
        <p className="field-hint">
          This copies the numbers on the products once. Stock you received at a warehouse is not
          included: move it to this branch with a transfer (Stock → Transfers).
        </p>
      )}
      <ErrorMessage message={error} />
      <div className="row">
        <Button type="button" variant="ghost" className="grow" onClick={onCancel}>
          Cancel
        </Button>
        <Button loading={busy} className="grow">
          Save branch
        </Button>
      </div>
    </form>
  );
}
