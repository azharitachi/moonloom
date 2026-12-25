import { useState } from 'react';
import { postForm } from '../../lib/postForm.js';
import { ordersApi } from '../../api/ordersApi.js';
import { formatPrice } from '../../lib/format.js';
import Button from '../ui/Button.jsx';
import PaymentProof from './PaymentProof.jsx';
import { ErrorMessage } from '../ui/Feedback.jsx';

// Paying online (JazzCash): go to the payment page, or ask whether a payment already went through.
// `started` is what checkout got back ({ form } or { error }); `onChanged` lets the page reload the order.
export default function OnlinePay({ order, phone, started, onChanged }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(started?.error || '');
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState(false);
  const status = order.payment?.status;
  const hasReceipt = status === 'proof_sent' || status === 'proof_rejected';
  const paid = order.payment?.status === 'paid';
  if (paid)
    return (
      <p className="success-box" data-testid="payment-paid">
        Payment received. Thank you!
      </p>
    );
  if (['cancelled', 'returned'].includes(order.status)) return null;
  const go = async (check) => {
    setBusy(check ? 'check' : 'pay');
    setError('');
    setNote('');
    try {
      const pay = await ordersApi.pay(order.order_number, phone, { check });
      if (pay.paid) {
        setNote('Payment received. Thank you!');
        onChanged?.();
      } else if (check && pay.paid === false) {
        setNote(
          'JazzCash has not confirmed a payment yet. It can take a minute. If it failed, press Pay now to try again.',
        );
      } else if (pay.form) {
        postForm(pay.form);
      } else if (pay.error) setError(pay.error);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="card stack" style={{ gap: 10, textAlign: 'left' }} data-testid="online-pay">
      <strong>Pay {formatPrice(order.total)} online</strong>
      <p className="muted" style={{ margin: 0 }}>
        Pay by card, JazzCash wallet or shop voucher on JazzCash's secure payment page. We start
        preparing your order once the payment is confirmed.
      </p>
      <ErrorMessage message={error} />
      {note && (
        <p className="success-box" style={{ margin: 0 }} data-testid="online-pay-note">
          {note}
        </p>
      )}
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Button loading={busy === 'pay'} onClick={() => go(false)} data-testid="online-pay-now">
          Pay now
        </Button>
        <Button
          variant="soft"
          loading={busy === 'check'}
          onClick={() => go(true)}
          data-testid="online-pay-check"
        >
          I have paid
        </Button>
      </div>
      {!hasReceipt && !receipt && (
        <div className="row">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setReceipt(true)}
            data-testid="online-pay-receipt"
          >
            Paid but still waiting? Send your receipt
          </Button>
        </div>
      )}
      {(hasReceipt || receipt) && (
        <PaymentProof order={order} phone={phone} onChanged={onChanged} online />
      )}
    </div>
  );
}
