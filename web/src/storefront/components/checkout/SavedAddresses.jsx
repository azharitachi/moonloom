import Field from '../../../shared/components/ui/Field.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// Logged-in shoppers pick one of their saved addresses instead of filling in the form again.
export default function SavedAddresses({ addresses, selected, onPick, form, set }) {
  return (
    <section className="card stack" style={{ gap: 12 }}>
      <h2 className="card-title">Deliver to</h2>
      <div className="stack" style={{ gap: 8 }} role="radiogroup" aria-label="Saved addresses">
        {addresses.map((address) => (
          <label key={address.id} className={`addr-pick${selected === address.id ? ' on' : ''}`}>
            <input
              type="radio"
              name="addr"
              checked={selected === address.id}
              onChange={() => onPick(address.id)}
            />
            <span>
              <strong>{address.label}</strong>
              {!!address.is_default && (
                <span className="badge badge-confirmed" style={{ marginLeft: 8 }}>
                  Preferred
                </span>
              )}
              <br />
              <span className="muted">
                {address.name} · {address.phone}
                <br />
                {address.address}, {address.city}
              </span>
            </span>
          </label>
        ))}
        <label className="addr-pick">
          <input type="radio" name="addr" checked={false} onChange={() => onPick('new')} />
          <span>
            <strong>Use a different address</strong>
          </span>
        </label>
      </div>
      <Field
        label="Note for the rider (optional)"
        maxLength={limits.riderNote}
        value={form.notes}
        onChange={(event) => set({ notes: event.target.value })}
      />
    </section>
  );
}
