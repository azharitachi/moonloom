import Field from '../../../shared/components/ui/Field.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

const CITIES = [
  'Karachi',
  'Lahore',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
  'Quetta',
  'Hyderabad',
  'Sialkot',
  'Gujranwala',
];

export default function AddressFields({ form, set }) {
  return (
    <section className="card form-grid">
      <h2 className="card-title">Delivery address</h2>
      <Field
        label="Street address"
        maxLength={limits.address}
        required
        value={form.address}
        onChange={(event) => set({ address: event.target.value })}
        autoComplete="street-address"
        placeholder="House, street, area"
      />
      <Field
        label="City"
        maxLength={limits.city}
        required
        list="cities"
        value={form.city}
        onChange={(event) => set({ city: event.target.value })}
        autoComplete="address-level2"
      />
      <datalist id="cities">
        {CITIES.map((city) => (
          <option key={city} value={city} />
        ))}
      </datalist>
      <Field
        label="Note for the rider (optional)"
        maxLength={limits.riderNote}
        value={form.notes}
        onChange={(event) => set({ notes: event.target.value })}
      />
    </section>
  );
}
