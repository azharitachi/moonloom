// Days and times for appointments. A day is 'YYYY-MM-DD' and a time is 'HH:MM', both as they are where the store is.
// An appointment holds 5-minute cells of its provider's day, which is how two people can never get the same minutes.
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
export const CELL_MINUTES = 5;

export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const toTime = (minutes) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// The cells from `start` for `duration` minutes (both in minutes since midnight).
export function cellsOf(start, duration) {
  const cells = [];
  for (let at = start; at < start + duration; at += CELL_MINUTES) cells.push(at / CELL_MINUTES);
  return cells;
}

const dayNumber = (day) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
export const addDays = (day, count) =>
  new Date((dayNumber(day) + count) * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
export const isDay = (value) =>
  DAY.test(String(value)) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

// The date and the minutes since midnight where the store is.
export function localNow(timezone, at = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(at)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

// The moment (milliseconds since 1970) when it is `time` on `day` in the store's time zone.
export function instantOf(day, time, timezone) {
  const [year, month, date] = day.split('-').map(Number);
  const minutes = toMinutes(time);
  const guess = Date.UTC(year, month - 1, date, Math.floor(minutes / 60), minutes % 60);
  const offsetAt = (ms) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      })
        .formatToParts(new Date(ms))
        .map((part) => [part.type, part.value]),
    );
    return (
      Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
      Math.floor(ms / 1000) * 1000
    );
  };
  const first = guess - offsetAt(guess);
  return guess - offsetAt(first);
}

// "Saturday 12 December" and "2:30 pm", for messages.
export const dayText = (day) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
export const timeText = (time) => {
  const minutes = toMinutes(time);
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
};
