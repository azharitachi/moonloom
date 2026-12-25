import { useState } from 'react';
import { useSettings } from '../../hooks/useSettings.js';
import { formatPrice } from '../../lib/format.js';
import Icon from '../ui/Icon.jsx';

// One line of account detail with a button that copies it (shoppers paste it into their banking app).
function Line({ label, value }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // no clipboard here: the value is still on screen to read
    }
  };
  return (
    <div className="bank-line">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
      <button type="button" className="bank-copy" onClick={copy} aria-label={`Copy ${label}`}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

// Where to send the money and where to send the receipt. `order` is optional: at checkout there is no order number yet.
export default function BankDetails({ order, total }) {
  const { bank } = useSettings();
  if (!bank) return null;
  const amount = order?.total ?? total;
  const ref = order?.order_number;
  const note = ref ? `Receipt for order ${ref}` : '';
  const whatsapp = bank.receiptWhatsapp.replace(/\D/g, '');
  return (
    <div className="bank-box" data-testid="bank-details">
      <strong>Send your payment here</strong>
      <div className="bank-lines">
        <Line label="Bank" value={bank.name} />
        <Line label="Account title" value={bank.title} />
        <Line label="Account number" value={bank.number} />
        <Line label="IBAN" value={bank.iban} />
        <Line label="Branch" value={bank.branch} />
        {amount != null && <Line label="Amount" value={formatPrice(amount)} />}
        {ref && <Line label="Reference" value={ref} />}
      </div>
      {bank.other && <p style={{ margin: 0 }}>{bank.other}</p>}
      {(whatsapp || bank.receiptEmail) && (
        <div className="stack" style={{ gap: 8 }}>
          <span className="muted">
            {ref
              ? `After paying, send a photo of the receipt with your order number (${ref}):`
              : 'After paying, send a photo of the receipt with your order number:'}
          </span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            {whatsapp && (
              <a
                className="btn btn-soft btn-sm"
                href={`https://wa.me/${whatsapp}${note ? `?text=${encodeURIComponent(note)}` : ''}`}
                target="_blank"
                rel="noreferrer"
                data-testid="receipt-whatsapp"
              >
                <Icon name="phone" /> WhatsApp {bank.receiptWhatsapp}
              </a>
            )}
            {bank.receiptEmail && (
              <a
                className="btn btn-soft btn-sm"
                href={`mailto:${bank.receiptEmail}${ref ? `?subject=${encodeURIComponent(note)}` : ''}`}
                data-testid="receipt-email"
              >
                <Icon name="mail" /> {bank.receiptEmail}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
