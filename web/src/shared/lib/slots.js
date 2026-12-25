// Showing time slots: "9–11 am", "Today", "Wed 10 Dec". Times and days come from the server as "09:00" and "2026-12-10".
const split = (hhmm) => {
  const [hour, minute] = hhmm.split(':').map(Number);
  return { hour: hour % 12 || 12, minute, suffix: hour < 12 ? 'am' : 'pm' };
};
const clock = ({ hour, minute }) =>
  minute ? `${hour}:${String(minute).padStart(2, '0')}` : `${hour}`;

export const formatClock = (hhmm) => {
  const time = split(hhmm);
  return `${clock(time)} ${time.suffix}`;
};

// "9–11 am" when both ends are am or both pm, otherwise "11 am – 1 pm"
export function formatRange(start, end) {
  const from = split(start);
  const to = split(end);
  return from.suffix === to.suffix
    ? `${clock(from)}–${clock(to)} ${to.suffix}`
    : `${formatClock(start)} – ${formatClock(end)}`;
}

const date = (day, options) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const addDay = (day, count) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const weekdayShort = (day) => date(day, { weekday: 'short' });
const dateShort = (day) => date(day, { day: 'numeric', month: 'short' }); // "10 Dec"
// "Wed 10 Dec"
export const formatDay = (day) => `${weekdayShort(day)} ${dateShort(day)}`;
// "Today", "Tomorrow", or "Wed 10 Dec" (`today` is the store's own date)
export const dayName = (day, today) =>
  day === today ? 'Today' : day === addDay(today, 1) ? 'Tomorrow' : formatDay(day);
// the two lines of a day button: "Today" over "10 Dec", "Wed" over "11 Dec"
export const dayParts = (day, today) => {
  const name = dayName(day, today);
  return { top: name === formatDay(day) ? weekdayShort(day) : name, sub: dateShort(day) };
};
// "Wednesday"
export const weekdayName = (day) => date(day, { weekday: 'long' });

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
// the week as shops read it: Monday first
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// What an order's slot says: "Wed 10 Dec, 9–11 am"
export const slotText = (slot) =>
  `${formatDay(slot.day)}, ${formatRange(slot.starts_at, slot.ends_at)}`;
