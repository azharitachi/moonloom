import Field from '../../../shared/components/ui/Field.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

export default function ContactFields({ form, set, hideEmail }) {
  return (
    <section className="card form-grid">
      <h2 className="card-title">Contact</h2>
      <Field
        label="Full name"
        maxLength={limits.personName}
        required
        value={form.name}
        onChange={(event) => set({ name: event.target.value })}
        autoComplete="name"
      />
      <Field
        label="Phone / WhatsApp"
        maxLength={limits.phone}
        phone
        required
        value={form.phone}
        onChange={(event) => set({ phone: event.target.value })}
        autoComplete="tel"
        placeholder="03xx xxxxxxx"
        hint="We confirm your order on this number"
      />
      {!hideEmail && (
        <Field
          label="Email"
          maxLength={limits.email}
          type="email"
          inputMode="email"
          required
          value={form.email}
          onChange={(event) => set({ email: event.target.value })}
          autoComplete="email"
        />
      )}
    </section>
  );
}
