import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { appointmentsApi } from '../../shared/api/appointmentsApi.js';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import Button from '../../shared/components/ui/Button.jsx';
import { EmptyState, ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { dayText, hoursText, range } from '../../shared/lib/appointments.js';
import { postForm } from '../../shared/lib/postForm.js';
import DetailsStep from '../components/book/DetailsStep.jsx';
import ProviderStep from '../components/book/ProviderStep.jsx';
import ServiceStep from '../components/book/ServiceStep.jsx';
import TimeStep from '../components/book/TimeStep.jsx';

const STEPS = ['service', 'provider', 'time', 'details'];

// Book an appointment: service, then a person (with their profile and their price), then a free time, then your details.
export default function BookPage() {
  const { appointments, appointmentsWord } = useSettings();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [service, setService] = useState(null);
  const [people, setPeople] = useState(null);
  const [person, setPerson] = useState(null);
  const [when, setWhen] = useState(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    note: '',
    paymentMethod: 'cod',
    whatsappUpdates: false,
  });
  const [captcha, setCaptcha] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const word = (info?.providerWord || appointmentsWord || 'Stylist').toLowerCase();

  useEffect(() => {
    if (!appointments) return;
    appointmentsApi
      .info()
      .then(setInfo)
      .catch((failure) => setError(failure.message));
  }, [appointments]);

  // a signed-in customer's details are filled in
  useEffect(() => {
    if (user)
      setForm((current) => ({
        ...current,
        name: current.name || user.name || '',
        email: current.email || user.email || '',
        phone: current.phone || user.phone || '',
      }));
  }, [user]);

  const chooseService = useCallback(async (item) => {
    setService(item);
    setPerson(null);
    setWhen(null);
    setPeople(null);
    try {
      const out = await appointmentsApi.providers(item.id);
      setPeople(out.providers);
      if (out.providers.length === 1) setPerson(out.providers[0]); // nobody to choose between
    } catch (failure) {
      setError(failure.message);
    }
  }, []);
  // /book?service=ID starts with that service chosen (the product page's "Book this service")
  useEffect(() => {
    const wanted = query.get('service');
    const found = info?.services.find((item) => item.id === wanted);
    if (found && !service) chooseService(found);
  }, [info, query, service, chooseService]);

  const step = !service ? 'service' : !person ? 'provider' : !when ? 'time' : 'details';
  const index = STEPS.indexOf(step);
  const loadTimes = useCallback(
    () => appointmentsApi.times(person.id, service.id),
    [person, service],
  );
  const back = (to) => {
    if (to === 'service') {
      setService(null);
      setPerson(null);
    }
    if (to === 'provider') setPerson(null);
    setWhen(null);
  };

  const ready =
    form.name.trim() &&
    form.phone.replace(/\D/g, '').length >= 7 &&
    /\S+@\S+\.\S+/.test(form.email);

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const out = await appointmentsApi.book({
        productId: service.id,
        providerId: person.id,
        day: when.day,
        start: when.start,
        paymentMethod: form.paymentMethod,
        note: form.note,
        whatsappUpdates: form.whatsappUpdates,
        turnstileToken: captcha,
        customer: { name: form.name, phone: form.phone, email: form.email },
      });
      try {
        sessionStorage.setItem(
          'last-appointment',
          JSON.stringify({ number: out.number, phone: form.phone }),
        );
      } catch {
        /* the page asks for the phone instead */
      }
      if (out.payment?.form) return postForm(out.payment.form);
      navigate(`/appointment/${encodeURIComponent(out.number)}`, {
        state: { phone: form.phone, fresh: true, paymentError: out.payment?.error },
      });
    } catch (failure) {
      setError(failure.message);
      setCaptchaKey((key) => key + 1);
      // someone else took the time meanwhile: go back to choosing one
      if (failure.status === 409) setWhen(null);
    } finally {
      setBusy(false);
    }
  };

  const summary = useMemo(
    () => (
      <aside className="bk-summary" data-testid="book-summary">
        <h2>Your appointment</h2>
        <dl>
          <div>
            <dt>Service</dt>
            <dd>
              <span>{service?.name || 'Not chosen yet'}</span>
              {service && (
                <button type="button" onClick={() => back('service')}>
                  Change
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>{word.charAt(0).toUpperCase() + word.slice(1)}</dt>
            <dd>
              <span>{person?.name || '—'}</span>
              {person && people?.length > 1 && (
                <button type="button" onClick={() => back('provider')}>
                  Change
                </button>
              )}
            </dd>
          </div>
          <div>
            <dt>When</dt>
            <dd>
              <span data-testid="summary-when">
                {when && person
                  ? `${dayText(when.day)}, ${range(when.start, addMinutes(when.start, person.duration))}`
                  : '—'}
              </span>
              {when && (
                <button type="button" onClick={() => setWhen(null)}>
                  Change
                </button>
              )}
            </dd>
          </div>
        </dl>
        {person && (
          <div className="bk-total">
            <span>
              Total <small className="muted">· {hoursText(person.duration)}</small>
            </span>
            <span data-testid="summary-total">{formatPrice(person.price)}</span>
          </div>
        )}
      </aside>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [service, person, when, people, word],
  );

  if (!appointments)
    return (
      <EmptyState
        icon="calendar"
        title="Bookings are not open"
        text="This store does not take appointments."
        to="/shop"
        action="Back to shop"
      />
    );
  if (error && !info) return <ErrorMessage message={error} />;
  if (!info) return <Spinner />;
  if (!info.services.length)
    return (
      <EmptyState
        icon="calendar"
        title="Nothing to book yet"
        text="We are setting up our services. Please check again soon."
        to="/contact"
        action="Contact us"
      />
    );

  return (
    <div className="bk" data-testid="book-page">
      <div className="stack" style={{ gap: 14 }}>
        <div>
          <h1>Book an appointment</h1>
          <ol className="bk-steps" aria-label="Steps">
            {['Service', word.charAt(0).toUpperCase() + word.slice(1), 'Time', 'Details'].map(
              (label, at) => (
                <li
                  key={label}
                  className={at === index ? 'on' : at < index ? 'done' : ''}
                  aria-current={at === index ? 'step' : undefined}
                >
                  {at < index ? (
                    <button type="button" onClick={() => back(STEPS[at])}>
                      {label}
                    </button>
                  ) : (
                    label
                  )}
                </li>
              ),
            )}
          </ol>
        </div>
        <ErrorMessage message={error} />
        {step === 'service' && <ServiceStep services={info.services} onPick={chooseService} />}
        {step === 'provider' && !people && <Spinner />}
        {step === 'provider' && people && (
          <>
            <h2 style={{ margin: 0 }}>Who would you like to book with?</h2>
            <ProviderStep people={people} word={word} onPick={setPerson} />
          </>
        )}
        {step === 'time' && (
          <>
            <h2 style={{ margin: 0 }}>Pick a day and time</h2>
            <TimeStep load={loadTimes} value={when} onPick={setWhen} />
          </>
        )}
        {step === 'details' && (
          <>
            <DetailsStep
              form={form}
              set={(patch) => setForm((current) => ({ ...current, ...patch }))}
              total={person.price}
              info={info}
              setCaptcha={setCaptcha}
              captchaKey={captchaKey}
              user={user}
            />
            <Button
              block
              loading={busy}
              disabled={!ready}
              onClick={submit}
              data-testid="book-confirm"
            >
              {form.paymentMethod === 'jazzcash' ? 'Continue to payment' : 'Confirm booking'}
            </Button>
          </>
        )}
      </div>
      {summary}
    </div>
  );
}

function addMinutes(start, minutes) {
  const total = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5)) + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
