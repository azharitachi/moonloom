import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ordersApi } from '../../shared/api/ordersApi.js';
import OrderCard from '../../shared/components/account/OrderCard.jsx';
import OrderProgress from '../components/account/OrderProgress.jsx';
import ReturnForm from '../components/account/ReturnForm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';

// "Where is my order?" without an account: order number + the phone used at checkout.
export default function TrackOrderPage() {
  const [params] = useSearchParams();
  const { state } = useLocation(); // arriving from the order confirmation brings the phone along, so it is one click
  const { user } = useAuth();
  const toast = useToast();
  const [number, setNumber] = useState(params.get('number') || '');
  const [phone, setPhone] = useState(state?.phone || '');
  const [found, setFound] = useState(null); // { order, reasons }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [returning, setReturning] = useState(false);

  const look = async (text = number, currentPhone = phone) => {
    setError('');
    setBusy(true);
    try {
      setFound(await ordersApi.track(text.trim(), currentPhone.trim()));
    } catch (failure) {
      setFound(null);
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (number && phone && state?.phone) look(number, phone);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const order = found?.order;
  return (
    <div className="stack track-page" style={{ gap: 16, maxWidth: 640, margin: '0 auto' }}>
      <header>
        <h1>Track your order</h1>
        <p className="muted">
          Enter the order number from your confirmation and the phone number you gave when ordering.
        </p>
      </header>
      <form
        className="card stack"
        style={{ gap: 12 }}
        onSubmit={(event) => {
          event.preventDefault();
          look();
        }}
      >
        <Field
          label="Order number"
          placeholder="ML-261123-1234"
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          autoComplete="off"
          required
        />
        <Field
          label="Phone number"
          phone
          placeholder="0300 1234567"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          autoComplete="tel"
          required
        />
        <ErrorMessage message={error} />
        <Button type="submit" loading={busy}>
          Find my order
        </Button>
        {!user && (
          <p className="muted">
            Have an account? <Link to="/login?next=/shopper">Log in</Link> to see all your orders in
            one place.
          </p>
        )}
      </form>

      {order && (
        <div className="stack" style={{ gap: 8 }}>
          <OrderCard
            order={order}
            shopper={{ phone: phone.trim(), onChanged: () => look(order.order_number, phone) }}
          />
          <div className="card stack" style={{ gap: 10, marginTop: -6 }}>
            <OrderProgress status={order.status} pickup={order.fulfilment?.method === 'pickup'} />
            {order.status === 'delivered' && order.return_info?.ok && (
              <Button variant="ghost" size="sm" onClick={() => setReturning(true)}>
                Return items
              </Button>
            )}
            {order.status === 'delivered' &&
              !order.return_info?.ok &&
              order.return_info?.reason &&
              !(order.returns || []).length && <p className="muted">{order.return_info.reason}</p>}
            {['pending', 'confirmed'].includes(order.status) && (
              <p className="muted">To cancel this order, please contact us.</p>
            )}
          </div>
          {user ? (
            <p className="muted">
              Want this order in your account? <Link to="/shopper">Open My account</Link> and choose
              “Add an order”.
            </p>
          ) : (
            <p className="muted">
              <Link to="/signup">Create an account</Link> with the same email and phone and this
              order is added to it automatically.
            </p>
          )}
        </div>
      )}

      <Sheet
        open={returning}
        onClose={() => setReturning(false)}
        title="Return items"
        variant="drawer"
      >
        {returning && order && (
          <ReturnForm
            order={order}
            reasons={found.reasons}
            request={(body) => ordersApi.trackReturn(order.order_number, phone.trim(), body)}
            upload={(file) => ordersApi.trackUpload(order.order_number, phone.trim(), file)}
            onDone={() => {
              setReturning(false);
              toast('Return request sent');
              look(order.order_number, phone);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
