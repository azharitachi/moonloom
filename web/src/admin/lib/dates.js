// Date helpers for forms.

// A date as YYYY-MM-DD (UTC), for <input type="date"> values and report ranges.
export const isoDate = (date) => date.toISOString().slice(0, 10);

// A stored timestamp as the value a <input type="datetime-local"> expects, in the person's own time zone.
export const toLocalInput = (iso) => {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
