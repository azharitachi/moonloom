import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { appointmentsApi } from '../../shared/api/appointmentsApi.js';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { dayShort, range, STATUS_LABEL } from '../../shared/lib/appointments.js';

// Signed in: your appointments, coming up first. Not signed in: find one with its booking number and your phone.
export default function MyAppointmentsPage() {
  const { appointments } = useSettings();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [number, setNumber] = useState(query.get('number') || '');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    appointmentsApi
      .mine()
      .then((out) => setItems(out.items))
      .catch((failure) => setError(failure.message));
  }, [user]);

  if (!appointments)
    return (
      <EmptyState icon="calendar" title="Bookings are not open" to="/shop" action="Back to shop" />
    );
  if (loading) return <Spinner />;

  const find = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const out = await appointmentsApi.lookup(number.trim(), phone);
      navigate(`/appointment/${encodeURIComponent(out.item.number)}`, { state: { phone } });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const upcoming = (items || []).filter((item) => item.status === 'booked');
  const past = (items || []).filter((item) => item.status !== 'booked');
  const row = (item) => (
    <Link
      key={item.id}
      to={`/appointment/${encodeURIComponent(item.number)}`}
      className="bk-service"
      data-testid="my-appointment"
    >
      <span className="bk-main">
        <strong>{item.service}</strong>
        <small>
          {dayShort(item.day)}, {range(item.start, item.end)} · with {item.provider}
        </small>
      </span>
      <span className="bk-price">
        {item.status === 'booked' ? formatPrice(item.price) : STATUS_LABEL[item.status]}
      </span>
    </Link>
  );

  return (
    <div
      className="stack"
      style={{ gap: 14, maxWidth: 640, margin: '0 auto' }}
      data-testid="my-appointments"
    >
      <div className="row between">
        <h1 style={{ margin: 0 }}>My appointments</h1>
        <Button to="/book" size="sm">
          Book
        </Button>
      </div>
      <ErrorMessage message={error} />
      {user ? (
        !items ? (
          <Spinner />
        ) : !items.length ? (
          <EmptyState
            icon="calendar"
            title="No appointments yet"
            text="When you book, it shows up here."
            to="/book"
            action="Book now"
          />
        ) : (
          <>
            {upcoming.length > 0 && (
              <section className="bk-list">
                <h2 className="bk-group">Coming up</h2>
                {upcoming.map(row)}
              </section>
            )}
            {past.length > 0 && (
              <section className="bk-list">
                <h2 className="bk-group">Earlier</h2>
                {past.map(row)}
              </section>
            )}
          </>
        )
      ) : (
        <form className="card stack" onSubmit={find} data-testid="appointment-lookup">
          <p className="muted" style={{ margin: 0 }}>
            Find your booking with the number from your confirmation and the phone you booked with.
            Or <Link to="/login">sign in</Link> to see all of them.
          </p>
          <Field
            label="Booking number"
            required
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            data-testid="lookup-number"
          />
          <Field
            label="Phone"
            phone
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            data-testid="lookup-phone"
          />
          <Button type="submit" loading={busy} disabled={!number || !phone}>
            Find my appointment
          </Button>
        </form>
      )}
    </div>
  );
}
