// Dates and times of appointments, written the way people read them. A day is 'YYYY-MM-DD', a time is 'HH:MM', as they are at the store.
import {
  addDays,
  dayText,
  daysBetween,
  timeText,
  toMinutes,
  weekdayOf,
} from '../../../../api/shared/services/appointments/time.js';

export { addDays, dayText, daysBetween, timeText, toMinutes, weekdayOf };

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
export const dayShort = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
export const weekdayShort = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
export const dayNumberOf = (day) => Number(day.slice(8, 10));
export const monthOf = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
export const range = (start, end) => `${timeText(start)} – ${timeText(end)}`;
export const hoursText = (minutes) => {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} h` : '', rest ? `${rest} min` : ''].filter(Boolean).join(' ');
};

export const STATUS_LABEL = {
  booked: 'Booked',
  completed: 'Visited',
  no_show: 'Did not come',
  cancelled: 'Cancelled',
};
export const STATUS_TONE = {
  booked: 'info',
  completed: 'ok',
  no_show: 'danger',
  cancelled: 'neutral',
};
export const PAY_LABEL = {
  cod: 'Pay at the store',
  bank_transfer: 'Bank transfer',
  jazzcash: 'Paid online',
};
