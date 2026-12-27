import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import Bookings from '../components/appointments/Bookings.jsx';
import BookingPanel from '../components/appointments/BookingPanel.jsx';
import Calendar from '../components/appointments/Calendar.jsx';
import DetailPanel from '../components/appointments/DetailPanel.jsx';
import Rules from '../components/appointments/Rules.jsx';
import { useAppointmentsOverview } from '../components/appointments/useAppointments.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { ErrorMessage, FormSkeleton } from '../../shared/components/ui/Feedback.jsx';
import '../components/appointments/appointments.css';
import './menu.css';

// Stores that take appointments: the day by person, every booking, and how booking works.
export default function AdminAppointments() {
  const { data, setData, error } = useAppointmentsOverview();
  const [tab, setTab] = useState('calendar');
  const [day, setDay] = useState('');
  const [open, setOpen] = useState('');
  const [booking, setBooking] = useState(null); // { day, providerId } while the booking panel is open
  const [reloadKey, setReloadKey] = useState(0);
  const [people, setPeople] = useState([]);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    if (data && !day) setDay(data.today);
  }, [data, day]);
  useEffect(() => {
    if (data)
      adminApi.appointments
        .providers()
        .then((out) => setPeople(out.items))
        .catch(() => {});
  }, [data, reloadKey]);

  if (error) return <ErrorMessage message={error} />;
  if (!data || !day) return <FormSkeleton />;
  const { config, summary } = data;

  return (
    <div className="stack" style={{ gap: 16 }} data-testid="appointments-page">
      <PageHeader
        title="Appointments"
        subtitle={`${summary.today.booked} to come today · ${summary.week} booked this week`}
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'calendar', label: 'Calendar', testid: 'tab-calendar' },
          { value: 'bookings', label: 'All bookings', testid: 'tab-bookings' },
          { value: 'rules', label: 'Settings', testid: 'tab-rules' },
        ]}
      />
      {tab === 'calendar' && (
        <Calendar
          today={data.today}
          day={day}
          setDay={setDay}
          reloadKey={reloadKey}
          config={config}
          onOpen={setOpen}
          onBook={setBooking}
        />
      )}
      {tab === 'bookings' && (
        <Bookings today={data.today} reloadKey={reloadKey} onOpen={setOpen} people={people} />
      )}
      {tab === 'rules' && (
        <Rules
          config={config}
          onSaved={(next) => setData((current) => ({ ...current, config: next }))}
        />
      )}
      <DetailPanel id={open} config={config} onClose={() => setOpen('')} onChanged={reload} />
      <BookingPanel
        open={!!booking}
        preset={booking}
        config={config}
        onClose={() => setBooking(null)}
        onBooked={() => {
          setBooking(null);
          reload();
        }}
      />
    </div>
  );
}
