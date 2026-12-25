// What the admin app knows about the subscription ending. Filled when the server answers "subscription ended"
// (only ever to an admin), read by the admin login page to show the support contact.
let ended = null;
const listeners = new Set();
export const getEnded = () => ended;
export function setEnded(info) {
  ended = info;
  listeners.forEach((listener) => listener());
}
export function onEnded(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const formatUntil = (iso) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export const formatDay = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
