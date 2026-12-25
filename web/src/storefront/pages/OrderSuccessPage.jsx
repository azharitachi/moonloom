import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ordersApi } from '../../shared/api/ordersApi.js';
import { slotText } from '../../shared/lib/slots.js';
import OnlinePay from '../../shared/components/orders/OnlinePay.jsx';
import BankDetails from '../../shared/components/orders/BankDetails.jsx';
import PaymentProof from '../../shared/components/orders/PaymentProof.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { formatPrice } from '../../shared/lib/format.js';

export default function OrderSuccessPage() {
  const { number } = useParams();
  const { state } = useLocation();
  const { whatsapp, bank } = useSettings();
  const [qs] = useSearchParams();
  const back = qs.get('payment'); // set when the shopper comes back from JazzCash: paid | failed | pending | unverified
  const [order, setOrder] = useState(state?.order);
  // coming back from JazzCash is a fresh page load, so ask for the order again with the number and phone saved at checkout
  const reload = useCallback(async () => {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem('last-online-order'));
    } catch {
      saved = null;
    }
    if (saved?.number !== number) return;
    try {
      setOrder((await ordersApi.track(saved.number, saved.phone)).order);
    } catch {
      // the Track page still works with the phone number
    }
  }, [number]);
  useEffect(() => {
    if (!state?.order || back) reload();
  }, [state?.order, back, reload]);

  const online = order?.payment_method === 'jazzcash' || (!order && !!back);
  const paid = order?.payment?.status === 'paid' || back === 'paid';
  // An online order is not confirmed until JazzCash says the money arrived: no green tick and no "Order placed!" before that.
  const waiting = online && !paid;
  const title = paid
    ? 'Payment received'
    : back === 'failed'
      ? 'Payment not completed'
      : back === 'unverified'
        ? 'We could not confirm your payment'
        : waiting
          ? 'Finish paying to confirm your order'
          : 'Order placed!';

  return (
    <div className="empty success-page">
      <span className={`success-mark${waiting ? ' warn' : ''}`}>
        <Icon name={waiting ? 'clock' : 'check'} />
      </span>
      <h1 data-testid="order-title">{title}</h1>
      {paid && back === 'paid' && (
        <p className="success-box" data-testid="pay-back-paid">
          Payment received. Thank you! Your order is confirmed.
        </p>
      )}
      {!paid && back === 'pending' && (
        <p className="wait-box" data-testid="pay-back-pending">
          JazzCash is still confirming your payment. This page will not say “confirmed” until it
          does. Press “I have paid” in a minute to check.
        </p>
      )}
      {!paid && back === 'failed' && (
        <p className="error-box" data-testid="pay-back-failed">
          Your order is saved, but the payment did not go through, so it is not confirmed. Press Pay
          now to try again.
        </p>
      )}
      {!paid && back === 'unverified' && (
        <p className="error-box" data-testid="pay-back-unverified">
          JazzCash replied, but we could not check that the money arrived, so the order is not
          confirmed. If money left your account, message us with the order number. Otherwise press
          Pay now to try again.
        </p>
      )}
      {waiting && !back && (
        <p className="wait-box" data-testid="pay-waiting">
          Your order is saved but not confirmed yet. We start preparing it as soon as JazzCash
          confirms your payment.
        </p>
      )}
      <p>
        Your order number is <strong>{number}</strong>.
      </p>
      {order?.slot && (
        <p className="success-box" data-testid="order-slot">
          {order.fulfilment?.method === 'pickup' ? 'Pickup time' : 'Delivery time'}:{' '}
          <strong>{slotText(order.slot)}</strong>
        </p>
      )}
      {order?.fulfilment?.method === 'pickup' && (
        <p className="success-box">
          Pick it up at <strong>{order.fulfilment.branch_name}</strong>
          {order.fulfilment.branch_address ? `, ${order.fulfilment.branch_address}` : ''}
          {order.fulfilment.branch_phone ? ` (${order.fulfilment.branch_phone})` : ''}. We will
          message you when it is ready.
        </p>
      )}
      {order?.fulfilment?.method === 'delivery' && (
        <p className="muted">
          It will be sent from <strong>{order.fulfilment.branch_name}</strong>.
        </p>
      )}
      {order && (
        <p className="muted">
          {order.payment_method === 'cod'
            ? order.fulfilment?.method === 'pickup'
              ? `Pay ${formatPrice(order.total)} at the branch.`
              : `Keep ${formatPrice(order.total)} ready for the rider.`
            : order.payment_method === 'jazzcash'
              ? `Your total is ${formatPrice(order.total)}.`
              : bank
                ? `Please pay ${formatPrice(order.total)} by bank transfer using the details below.`
                : `Please pay ${formatPrice(order.total)}. We'll send you our bank details shortly.`}
        </p>
      )}
      {order?.payment_method === 'bank_transfer' && (
        <>
          <BankDetails order={order} />
          <PaymentProof order={order} phone={order.phone} />
        </>
      )}
      {order?.payment_method === 'jazzcash' && (
        <OnlinePay order={order} phone={order.phone} started={state?.payment} onChanged={reload} />
      )}
      {!order && online && (
        <p className="muted">
          To pay again or check this order, open Track order and enter your phone number.
        </p>
      )}
      {order?.rx && (
        <p className="success-box" data-testid="rx-note">
          {order.rx.status === 'approved'
            ? 'Your saved prescription is approved, so we can confirm your order.'
            : 'A pharmacist will check your prescription first. We hold your order until it is approved, and you can follow the status when you track it.'}
        </p>
      )}
      <p className="muted">
        We'll confirm your order on <strong>{order?.phone || 'your phone'}</strong>{' '}
        {order?.fulfilment?.method === 'pickup' ? 'before we prepare it.' : 'before it ships.'}
      </p>
      {state?.accountCreated && (
        <p className="success-box">Your account is ready and you're logged in.</p>
      )}
      {whatsapp && (
        <a
          className="btn btn-soft btn-block"
          href={`https://wa.me/${whatsapp.replace(/\D/g, '')}`}
          target="_blank"
          rel="noreferrer"
        >
          <Icon name="phone" /> Message us on WhatsApp
        </a>
      )}
      <Button
        to={`/track?number=${encodeURIComponent(number)}`}
        state={{ phone: order?.phone }}
        variant="soft"
        block
      >
        Track this order
      </Button>
      <Button to="/shop" block>
        Continue shopping
      </Button>
    </div>
  );
}
