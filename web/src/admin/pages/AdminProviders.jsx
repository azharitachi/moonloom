import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import ProviderPanel from '../components/appointments/ProviderPanel.jsx';
import { useAppointmentsOverview } from '../components/appointments/useAppointments.js';
import Badge from '../components/ui/Badge.jsx';
import EmptyBlock from '../components/ui/EmptyBlock.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { WEEKDAYS } from '../../shared/lib/appointments.js';
import '../components/appointments/appointments.css';
import './menu.css';

// Who takes appointments (with their profile, hours and prices), and which products are services that can be booked.
export default function AdminProviders() {
  const { data, error } = useAppointmentsOverview();
  const toast = useToast();
  const [tab, setTab] = useState('people');
  const [people, setPeople] = useState(null);
  const [services, setServices] = useState(null);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, person = edit
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState('');

  const load = useCallback(async () => {
    try {
      const [list, items] = await Promise.all([
        adminApi.appointments.providers(),
        adminApi.appointments.services(),
      ]);
      setPeople(list.items);
      setServices(items.items);
    } catch (problem) {
      setFailure(problem.message);
    }
  }, []);
  useEffect(() => {
    if (data) load();
  }, [data, load]);

  if (error || failure) return <ErrorMessage message={error || failure} />;
  if (!data || !people || !services) return <FormSkeleton />;
  const word = data.config.providerWord;

  const saveService = async (item, patch) => {
    try {
      const next = { bookable: item.bookable, duration: item.duration, ...patch };
      setServices((await adminApi.appointments.saveService(item.id, next)).items);
      toast(next.bookable ? 'Saved' : `${item.name} is no longer booked by time`);
      const list = await adminApi.appointments.providers();
      setPeople(list.items);
    } catch (problem) {
      toast(problem.message);
    }
  };

  const shown = services.filter((item) =>
    `${item.name} ${item.category}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const nameOf = (id) => services.find((item) => item.id === id)?.name;

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="providers-page">
      <PageHeader
        title="Team and services"
        subtitle="Who takes appointments and what customers can book with them."
      >
        {tab === 'people' && (
          <Button onClick={() => setEditing({})} data-testid="add-provider">
            Add a {word.toLowerCase()}
          </Button>
        )}
      </PageHeader>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'people', label: `${word}s`, testid: 'tab-people' },
          { value: 'services', label: 'Services', testid: 'tab-services' },
        ]}
      />

      {tab === 'people' && (
        <>
          {services.every((item) => !item.bookable) && (
            <Callout tone="tip" title="Start with your services">
              Choose which products are services on the Services tab, then add who does them.
            </Callout>
          )}
          {!people.length ? (
            <EmptyBlock
              icon="users"
              title={`No ${word.toLowerCase()}s yet`}
              text="Add the people customers can book with, their working hours and the services they do."
              action={`Add a ${word.toLowerCase()}`}
              onAction={() => setEditing({})}
            />
          ) : (
            <div className="apx-card-list">
              {people.map((person) => (
                <article
                  className={`apx-person${person.active ? '' : ' is-off'}`}
                  key={person.id}
                  data-testid={`person-${person.name}`}
                >
                  <div className="apx-person-top">
                    {person.photo ? (
                      <img className="apx-face" src={person.photo} alt="" />
                    ) : (
                      <span className="apx-face">{person.name.slice(0, 1).toUpperCase()}</span>
                    )}
                    <div>
                      <strong>{person.name}</strong>
                      <div className="muted">{person.title || word}</div>
                    </div>
                  </div>
                  <div className="apx-hist">
                    {!person.active && <Badge tone="neutral">Not taking bookings</Badge>}
                    <Badge tone="info">
                      {person.services.length} service{person.services.length === 1 ? '' : 's'}
                    </Badge>
                    <Badge tone="neutral">
                      {[...new Set(person.hours.map((item) => item.weekday))].length} days a week
                    </Badge>
                  </div>
                  <p className="muted" style={{ margin: 0 }}>
                    {person.services
                      .slice(0, 3)
                      .map((item) => nameOf(item.productId))
                      .filter(Boolean)
                      .join(', ') || 'No services yet'}
                  </p>
                  <div className="apx-actions">
                    <Button
                      variant="soft"
                      size="sm"
                      onClick={() => setEditing(person)}
                      data-testid="edit-provider"
                    >
                      Edit
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'services' && (
        <div data-testid="services-tab">
          <Callout tone="info" title="A service is a product with a time">
            Turn on "Book by time" for each product that customers should book instead of buying. A
            package of two services is simply another service with its own time and price.
          </Callout>
          <div style={{ margin: '12px 0' }}>
            <Field
              label="Find a product"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {shown.map((item) => (
            <div className="apx-svc-row" key={item.id} data-testid={`service-${item.name}`}>
              <div>
                <strong>{item.name}</strong>
                <div className="muted">
                  {item.category} · {formatPrice(item.price)}
                  {item.bookable &&
                    ` · ${item.providers} ${item.providers === 1 ? word.toLowerCase() : `${word.toLowerCase()}s`}`}
                </div>
              </div>
              {item.bookable ? (
                <ServiceMinutes
                  item={item}
                  onSave={(duration) => saveService(item, { duration })}
                />
              ) : (
                <span />
              )}
              <div className="menu-line" style={{ justifyContent: 'flex-end' }}>
                <span className="muted">Book by time</span>
                <Switch
                  label={`Book ${item.name} by time`}
                  checked={item.bookable}
                  onChange={(value) => saveService(item, { bookable: value })}
                />
              </div>
            </div>
          ))}
          {!shown.length && (
            <p className="muted">No products found. Add them under Products first.</p>
          )}
        </div>
      )}
      <span hidden>{WEEKDAYS.length}</span>

      <ProviderPanel
        open={editing !== null}
        person={editing?.id ? editing : null}
        word={word}
        services={services}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load();
        }}
      />
    </div>
  );
}

function ServiceMinutes({ item, onSave }) {
  const [value, setValue] = useState(String(item.duration));
  return (
    <input
      type="number"
      min="5"
      step="5"
      aria-label={`${item.name} takes minutes`}
      value={value}
      data-testid={`service-minutes-${item.name}`}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => Number(value) !== item.duration && onSave(Number(value))}
    />
  );
}
