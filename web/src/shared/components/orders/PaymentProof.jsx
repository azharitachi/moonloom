import { useRef, useState } from 'react';
import { ordersApi } from '../../api/ordersApi.js';
import { formatPrice } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import { ErrorMessage } from '../ui/Feedback.jsx';

const MAX_MB = 6;

// Bank transfer (or JazzCash that was not confirmed): the shopper sends a picture of the receipt, and sees whether the shop has accepted it.
export default function PaymentProof({ order, phone, onChanged, online = false }) {
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const proofs = order.payment?.proofs || [];
  const last = proofs[proofs.length - 1];
  const paid = order.payment?.status === 'paid';
  const waiting = sent || order.payment?.status === 'proof_sent';
  const refused = !sent && order.payment?.status === 'proof_rejected';

  const pick = (event) => {
    const currentFile = event.target.files?.[0];
    setError('');
    if (!currentFile) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(currentFile.type))
      return setError('Use a JPG, PNG or WebP photo, or a PDF.');
    if (currentFile.size > MAX_MB * 1024 * 1024)
      return setError(`The file can be up to ${MAX_MB} MB.`);
    setFile(currentFile);
  };
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await ordersApi.paymentProof(order.order_number, phone, file, { reference, amount });
      setSent(true);
      setFile(null);
      setReference('');
      setAmount('');
      onChanged?.();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  if (paid)
    return (
      <p className="success-box" data-testid="payment-paid">
        Payment received. Thank you!
      </p>
    );
  return (
    <div className="card stack" style={{ gap: 10, textAlign: 'left' }} data-testid="payment-proof">
      <strong>{online ? 'Paid on JazzCash but not confirmed?' : 'Pay by bank transfer'}</strong>
      {waiting ? (
        <p className="success-box" style={{ margin: 0 }} data-testid="proof-waiting">
          We received your receipt. We will confirm your payment shortly.
        </p>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          {online
            ? `If JazzCash took ${formatPrice(order.total)} from you but this page still says waiting, upload a screenshot of the JazzCash receipt. We check it and confirm your order.`
            : `Transfer ${formatPrice(order.total)} to the account we send you, then upload a photo or screenshot of the receipt here. We start preparing your order once the payment is confirmed.`}
        </p>
      )}
      {refused && last?.reject_reason && (
        <p style={{ margin: 0, color: 'var(--danger, #b42318)' }} data-testid="proof-refused">
          Your last receipt was not accepted: {last.reject_reason}
        </p>
      )}
      {!waiting && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={pick}
            hidden
            data-testid="proof-file"
          />
          <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Button
              variant="soft"
              size="sm"
              onClick={() => input.current?.click()}
              data-testid="proof-choose"
            >
              {file ? 'Choose another file' : 'Choose receipt'}
            </Button>
            {file && <span className="muted">{file.name}</span>}
          </div>
          <Field
            label={online ? 'JazzCash transaction id' : 'Transaction id or sender name'}
            optional
            value={reference}
            maxLength={80}
            onChange={(event) => setReference(event.target.value)}
            data-testid="proof-reference"
          />
          <Field
            label="Amount sent"
            optional
            type="number"
            inputMode="numeric"
            prefix="Rs."
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          <ErrorMessage message={error} />
          <Button loading={busy} disabled={!file} onClick={send} data-testid="proof-send">
            Send receipt
          </Button>
        </>
      )}
    </div>
  );
}
