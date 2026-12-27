import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { appointmentsApi } from '../../shared/api/appointmentsApi.js';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import BankDetails from '../../shared/components/orders/BankDetails.jsx';
import OnlinePay from '../../shared/components/orders/OnlinePay.jsx';
import PaymentProof from '../../shared/components/orders/PaymentProof.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import {
  dayText,
  hoursText,
  PAY_LABEL,
  range,
  STATUS_LABEL,
} from '../../shared/lib/appointments.js';
import { DayAndTime } from '../components/book/TimeStep.jsx';

const saved = () => {
  try {
    return JSON.parse(sessionStorage.getItem('last-appointment')) || {};
  } catch {
    return {};
  }
};

// A calendar file (.ics) so the booking can be added to the phone's calendar. Times are written as the store's local time.
function calendarFile(item, place) {
  const stamp = (day, time) => `${day.replaceAll('-', '')}T${time.replace(':', '')}00`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Store//Appointments//EN',
    'BEGIN:VEVENT',
    `UID:${item.id}@appointment`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${stamp(item.day, item.start)}`,
    `DTEND:${stamp(item.day, item.end)}`,
    `SUMMARY:${item.service} with ${item.provider}`,
    `DESCRIPTION:Booking ${item.number}${place ? `. ${place}` : ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `appointment-${item.number}.ics`;
  link.click();
  URL.revokeObjectURL(url);
}

const HEAD = {
  booked: ['check', 'You are booked in'],
  completed: ['check', 'Thank you for coming'],
  no_show: ['clock', 'This appointment was missed'],
  cancelled: ['clock', 'This appointment was cancelled'],
};

// One booking: when, who, how to pay, and what you can still do (add to calendar, move it, cancel it).
export default function AppointmentPage() {
  const { number } = useParams();
  const { state } = useLocation();
  const [query] = useSearchParams();
  const { user } = useAuth();
  const { whatsapp } = useSettings();
  const confirm = useConfirm();
  const [phone, setPhone] = useState(state?.phone || saved().phone || '');
  const [ask, setAsk] = useState(false);
  const [item, setItem] = useState(null);
  const [order, setOrder] = useState(null);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(null); // { days, value }
  const back = query.get('payment'); // set when the customer comes back from JazzCash
  const proof = user ? {} : { number, phone };

  const load = useCallback(
    async (currentPhone) => {
      setError('');
      try {
        if (user) {
          const mine = (await appointmentsApi.mine()).items.find(
            (entry) => entry.number === number,
          );
          if (mine) {
            const out = await appointmentsApi.get(mine.id, {});
            setItem(out.item);
            setOrder(out.order);
            setPhone(out.phone);
            return;
          }
        }
        if (!currentPhone) return setAsk(true);
        const out = await appointmentsApi.lookup(number, currentPhone);
        setItem(out.item);
        setOrder(out.order);
        setAsk(false);
      } catch (failure) {
        setError(failure.message);
        setAsk(!user);
      }
    },
    [user, number],
  );
  useEffect(() => {
    load(phone);
    appointmentsApi
      .info()
      .then(setInfo)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [number, user]);

  const cancel = async () => {
    const free = item.freeCancel;
    const fee = Math.round((item.price * item.lateFeePercent) / 100);
    const sure = await confirm({
      title: 'Cancel this appointment?',
      text: free
        ? 'There is no charge. The time goes back to other customers.'
        : fee > 0
          ? `This is inside the ${item.cancelHours}-hour free window, so a fee of ${formatPrice(fee)} applies.`
          : 'The time goes back to other customers.',
      confirmLabel: 'Cancel appointment',
      cancelLabel: 'Keep it',
      danger: true,
    });
    if (!sure) return;
    setBusy(true);
    try {
      setItem((await appointmentsApi.cancel(item.id, proof, '')).item);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const startMove = async () => {
    setError('');
    try {
      const out = await appointmentsApi.timesFor(item.id, proof);
      setMoving({ days: out.days, value: null });
    } catch (failure) {
      setError(failure.message);
    }
  };
  const confirmMove = async () => {
    setBusy(true);
    try {
      setItem((await appointmentsApi.move(item.id, proof, moving.value)).item);
      setMoving(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const reload = async () => {
    if (!item) return;
    try {
      const out = await appointmentsApi.get(item.id, proof);
      setItem(out.item);
      setOrder(out.order);
    } catch {
      /* the page keeps what it has */
    }
  };

  if (ask && !item)
    return (
      <form
        className="card stack"
        style={{ maxWidth: 440, margin: '24px auto' }}
        onSubmit={(event) => {
          event.preventDefault();
          load(phone);
        }}
        data-testid="appointment-phone"
      >
        <h1 style={{ margin: 0 }}>Your appointment {number}</h1>
        <p className="muted" style={{ margin: 0 }}>
          Enter the phone number you booked with to see it.
        </p>
        <ErrorMessage message={error} />
        <Field
          label="Phone"
          phone
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
        <Button type="submit" disabled={!phone}>
          Show my appointment
        </Button>
      </form>
    );
  if (!item) return error ? <ErrorMessage message={error} /> : <Spinner />;

  const [icon, title] = HEAD[item.status];
  const paid = order?.payment?.status === 'paid' || back === 'paid';
  const online = item.paymentMethod === 'jazzcash';
  const waiting = online && !paid && item.status === 'booked';

  return (
    <div
      className="stack"
      style={{ gap: 14, maxWidth: 640, margin: '0 auto' }}
      data-testid="appointment-page"
    >
      <div className="bk-state">
        <span className={`success-mark${item.status === 'booked' && !waiting ? '' : ' warn'}`}>
          <Icon name={waiting ? 'clock' : icon} />
        </span>
        <div>
          <h1 style={{ margin: 0 }} data-testid="appointment-title">
            {waiting ? 'Finish paying to confirm' : title}
          </h1>
          <span className="muted">Booking {item.number}</span>
        </div>
      </div>
      <ErrorMessage message={error} />
      {back === 'failed' && (
        <p className="error-box">
          The payment did not go through, so the time is not confirmed yet. Press Pay now to try
          again.
        </p>
      )}
      {back === 'paid' && <p className="success-box">Payment received. Thank you!</p>}
      {state?.paymentError && <p className="error-box">{state.paymentError}</p>}

      <section className="card stack" style={{ gap: 10 }}>
        <dl className="bk-kv" data-testid="appointment-details">
          <dt>Service</dt>
          <dd>{item.service}</dd>
          <dt>With</dt>
          <dd>{item.provider}</dd>
          <dt>When</dt>
          <dd data-testid="appointment-when">
            {dayText(item.day)}, {range(item.start, item.end)}
          </dd>
          <dt>Takes</dt>
          <dd>{hoursText(item.duration)}</dd>
          <dt>Price</dt>
          <dd>{formatPrice(item.price)}</dd>
          <dt>Payment</dt>
          <dd>
            {PAY_LABEL[item.paymentMethod]}
            {paid ? ' · paid' : ''}
          </dd>
          {item.status !== 'booked' && (
            <>
              <dt>Status</dt>
              <dd data-testid="appointment-status">{STATUS_LABEL[item.status]}</dd>
            </>
          )}
          {item.fee > 0 && (
            <>
              <dt>Fee</dt>
              <dd>{formatPrice(item.fee)}</dd>
            </>
          )}
        </dl>
        {info?.placeNote && item.status === 'booked' && (
          <p className="success-box" style={{ margin: 0 }}>
            {info.placeNote}
          </p>
        )}
      </section>

      {item.status === 'booked' && item.paymentMethod === 'cod' && (
        <p className="muted" style={{ margin: 0 }}>
          Pay {formatPrice(item.total)} at the store when you come in.
        </p>
      )}
      {item.status === 'booked' && order && item.paymentMethod === 'bank_transfer' && (
        <>
          <BankDetails order={order} />
          <PaymentProof order={order} phone={phone} onChanged={reload} />
        </>
      )}
      {item.status === 'booked' && order && online && (
        <OnlinePay order={order} phone={phone} onChanged={reload} />
      )}

      {item.status === 'booked' && (
        <div className="bk-actions">
          <Button
            variant="soft"
            onClick={() => calendarFile(item, info?.placeNote)}
            data-testid="add-calendar"
          >
            <Icon name="calendar" /> Add to calendar
          </Button>
          {item.canChange && (
            <Button variant="soft" onClick={startMove} data-testid="appointment-move">
              Change time
            </Button>
          )}
          {item.canCancel && (
            <Button
              variant="ghost"
              loading={busy}
              onClick={cancel}
              data-testid="appointment-cancel"
            >
              Cancel
            </Button>
          )}
        </div>
      )}
      {item.status === 'booked' && !item.canChange && item.canCancel && (
        <p className="bk-policy" data-testid="late-note">
          Changing the time is free up to {item.cancelHours} hours before.
          {whatsapp
            ? ` To move this one, message us at ${whatsapp}.`
            : ' To move this one, please contact us.'}
          {item.lateFeePercent > 0 && ` Cancelling now costs ${item.lateFeePercent}% of the price.`}
        </p>
      )}
      {item.status === 'cancelled' && (
        <Button to="/book" data-testid="book-again">
          Book another time
        </Button>
      )}
      <p style={{ margin: 0 }}>
        <Link to="/appointments">All my appointments</Link>
      </p>

      <Sheet
        open={!!moving}
        onClose={() => setMoving(null)}
        variant="drawer"
        title="Change the time"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMoving(null)}>
              Back
            </Button>
            <Button
              loading={busy}
              disabled={!moving?.value}
              onClick={confirmMove}
              data-testid="move-confirm"
            >
              Move to this time
            </Button>
          </>
        }
      >
        {moving && (
          <div data-testid="move-panel">
            <DayAndTime
              days={moving.days}
              value={moving.value}
              onChange={(value) => setMoving({ ...moving, value })}
            />
          </div>
        )}
      </Sheet>
    </div>
  );
}
