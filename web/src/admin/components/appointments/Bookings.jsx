import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import Badge from '../ui/Badge.jsx';
import EmptyBlock from '../ui/EmptyBlock.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import {
  dayShort,
  PAY_LABEL,
  range,
  STATUS_LABEL,
  STATUS_TONE,
} from '../../../shared/lib/appointments.js';

const STATUS_OPTIONS = [
  { value: '', label: 'Any status' },
  { value: 'booked', label: STATUS_LABEL.booked },
  { value: 'completed', label: STATUS_LABEL.completed },
  { value: 'no_show', label: STATUS_LABEL.no_show },
  { value: 'cancelled', label: STATUS_LABEL.cancelled },
];

// Every booking, newest first: search by name, phone or booking number, or filter by status, day and person.
export default function Bookings({ today, reloadKey, onOpen, people }) {
  const [filters, setFilters] = useState({ status: '', providerId: '', q: '', from: '', to: '' });
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      adminApi.appointments
        .list(Object.fromEntries(Object.entries(filters).filter(([, value]) => value)))
        .then((result) => setItems(result.items))
        .catch((failure) => setError(failure.message));
    }, 200);
    return () => clearTimeout(timer);
  }, [filters, reloadKey]);
  const set = (key) => (value) => setFilters((current) => ({ ...current, [key]: value }));

  return (
    <div data-testid="bookings">
      <div className="apx-filters">
        <div className="apx-search">
          <Field
            label="Search"
            type="search"
            placeholder="Name, phone or booking number"
            value={filters.q}
            data-testid="bookings-search"
            onChange={(event) => set('q')(event.target.value)}
          />
        </div>
        <Field label="Status">
          <Select
            label="Status"
            value={filters.status}
            onChange={set('status')}
            options={STATUS_OPTIONS}
          />
        </Field>
        <Field label="Person">
          <Select
            label="Person"
            value={filters.providerId}
            onChange={set('providerId')}
            options={[
              { value: '', label: 'Everyone' },
              ...people.map((person) => ({ value: person.id, label: person.name })),
            ]}
          />
        </Field>
        <Field
          label="From"
          type="date"
          value={filters.from}
          onChange={(event) => set('from')(event.target.value)}
        />
        <Field
          label="To"
          type="date"
          value={filters.to}
          onChange={(event) => set('to')(event.target.value)}
        />
      </div>
      {error && <ErrorMessage message={error} />}
      {!items && !error && <TableSkeleton rows={6} cols={5} />}
      {items && !items.length && (
        <EmptyBlock
          icon="calendar"
          title="No bookings found"
          text="Bookings appear here as soon as customers book, or when you book for them."
        />
      )}
      {items?.length > 0 && (
        <table className="apx-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Customer</th>
              <th>Service</th>
              <th>Price</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr
                key={item.id}
                className="apx-click"
                onClick={() => onOpen(item.id)}
                data-testid="booking-row"
              >
                <td>
                  <strong>{dayShort(item.day)}</strong>
                  <div className="muted">{range(item.start, item.end)}</div>
                </td>
                <td>
                  {item.customer.name}
                  <div className="muted">{item.customer.phone}</div>
                </td>
                <td>
                  {item.service}
                  <div className="muted">with {item.provider}</div>
                </td>
                <td>
                  {formatPrice(item.price)}
                  <div className="muted">{PAY_LABEL[item.paymentMethod]}</div>
                </td>
                <td>
                  <Badge tone={STATUS_TONE[item.status]}>{STATUS_LABEL[item.status]}</Badge>
                  {item.fee > 0 && <div className="muted">Fee {formatPrice(item.fee)}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span hidden>{today}</span>
    </div>
  );
}
