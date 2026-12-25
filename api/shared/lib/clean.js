// Tiny cleaners for settings that come from a form: each returns a safe value or the fallback.
export const str = (text, max, fallback = '') =>
  typeof text === 'string' ? text.trim().slice(0, max) : fallback;
export const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
