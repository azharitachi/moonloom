import { useSettings } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';
import BankDetails from '../../../shared/components/orders/BankDetails.jsx';

const OPTIONS = [
  ['cod', 'cash', 'Cash on delivery', 'Pay the rider when your parcel arrives.'],
  ['bank_transfer', 'bank', 'Bank transfer', 'We message you our account details to confirm.'],
];

const ONLINE = [
  'jazzcash',
  'lock',
  'Pay online',
  'Card, JazzCash wallet or shop voucher on the secure JazzCash payment page.',
];

export default function PaymentOptions({ value, onChange, pickup, total }) {
  const { payOnline, bank } = useSettings();
  const options = payOnline ? [...OPTIONS, ONLINE] : OPTIONS;
  return (
    <section className="card stack">
      <h2 className="card-title" style={{ marginBottom: 0 }}>
        Payment
      </h2>
      {options.map(([id, icon, label, content]) => {
        const text =
          pickup && id === 'cod'
            ? 'Pay at the branch when you collect your order.'
            : id === 'bank_transfer' && bank
              ? 'Send the money to our account after you place the order, then send us the receipt.'
              : content;
        return (
          <label key={id} className={`paycard${value === id ? ' on' : ''}`}>
            <input
              type="radio"
              name="payment"
              checked={value === id}
              onChange={() => onChange({ paymentMethod: id })}
            />
            <Icon name={icon} />
            <span>
              <strong>{label}</strong>
              <br />
              <span className="muted">{text}</span>
            </span>
          </label>
        );
      })}
      {value === 'bank_transfer' && <BankDetails total={total} />}
    </section>
  );
}
