import { useSettings } from '../../../shared/hooks/useSettings.js';
import Field from '../../../shared/components/ui/Field.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import BankDetails from '../../../shared/components/orders/BankDetails.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import Turnstile from '../checkout/Turnstile.jsx';

const OPTIONS = [
  ['cod', 'cash', 'Pay at the store', 'Pay when you come in.'],
  [
    'bank_transfer',
    'bank',
    'Bank transfer',
    'Send the money to our account, then send us the receipt.',
  ],
];
const ONLINE = [
  'jazzcash',
  'lock',
  'Pay online',
  'Card, JazzCash wallet or shop voucher on the secure JazzCash payment page.',
];

// Step 4: who is coming, how they will pay, and the cancellation rules in plain words.
export default function DetailsStep({ form, set, total, info, setCaptcha, captchaKey, user }) {
  const { payOnline, waUpdates } = useSettings();
  const options = payOnline ? [...OPTIONS, ONLINE] : OPTIONS;
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="step-details">
      <section className="card form-grid">
        <h2 className="card-title">Your details</h2>
        {user && (
          <p className="success-box" style={{ margin: 0 }}>
            Booking as {user.name} ({user.email})
          </p>
        )}
        <Field
          label="Full name"
          required
          maxLength={limits.personName}
          value={form.name}
          autoComplete="name"
          data-testid="book-name"
          onChange={(event) => set({ name: event.target.value })}
        />
        <Field
          label="Phone / WhatsApp"
          phone
          required
          maxLength={limits.phone}
          value={form.phone}
          autoComplete="tel"
          placeholder="03xx xxxxxxx"
          hint="We use it to find your booking."
          data-testid="book-phone"
          onChange={(event) => set({ phone: event.target.value })}
        />
        <Field
          label="Email"
          type="email"
          inputMode="email"
          required
          maxLength={limits.email}
          value={form.email}
          autoComplete="email"
          hint="Your booking and any change are sent here."
          data-testid="book-email"
          onChange={(event) => set({ email: event.target.value })}
        />
        <Field
          label="Anything we should know?"
          optional
          maxLength={300}
          value={form.note}
          data-testid="book-note"
          onChange={(event) => set({ note: event.target.value })}
        />
        {waUpdates && (
          <label className="check">
            <input
              type="checkbox"
              checked={!!form.whatsappUpdates}
              onChange={(event) => set({ whatsappUpdates: event.target.checked })}
            />{' '}
            Send me my booking and a reminder on WhatsApp
          </label>
        )}
      </section>
      <section className="card stack">
        <h2 className="card-title" style={{ marginBottom: 0 }}>
          Payment
        </h2>
        {options.map(([id, icon, label, text]) => (
          <label key={id} className={`paycard${form.paymentMethod === id ? ' on' : ''}`}>
            <input
              type="radio"
              name="payment"
              checked={form.paymentMethod === id}
              onChange={() => set({ paymentMethod: id })}
              data-testid={`pay-${id}`}
            />
            <Icon name={icon} />
            <span>
              <strong>{label}</strong>
              <br />
              <span className="muted">{text}</span>
            </span>
          </label>
        ))}
        {form.paymentMethod === 'bank_transfer' && <BankDetails total={total} />}
      </section>
      <p className="bk-policy" data-testid="policy">
        <Icon name="clock" />{' '}
        {info.cancelHours > 0
          ? `Cancel or change the time for free up to ${info.cancelHours} hours before.`
          : 'You can cancel or change the time until it starts.'}
        {info.lateFeePercent > 0 &&
          ` After that, a fee of ${info.lateFeePercent}% of the price applies.`}
      </p>
      <Turnstile onToken={setCaptcha} resetKey={captchaKey} />
    </div>
  );
}
