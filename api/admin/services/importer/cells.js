// Tiny helpers for reading spreadsheet cells (everything arrives as string / number / boolean / null).

export const str = (value) => (value == null ? '' : String(value).trim());

export function bool(value, fallback) {
  const lowerCase = str(value).toLowerCase();
  if (!lowerCase) return fallback;
  if (['yes', 'y', 'true', '1', 'on', 'visible', 'active'].includes(lowerCase)) return 1;
  if (['no', 'n', 'false', '0', 'off', 'hidden', 'inactive'].includes(lowerCase)) return 0;
  return null; // not understood
}

// "Rs. 3,200" -> 3200. Returns null when blank, NaN when not a whole number.
export function int(value) {
  if (value == null || str(value) === '') return null;
  if (typeof value === 'number')
    return Number.isInteger(value) ? value : Math.round(value) === value ? value : NaN;
  const text = str(value).replace(/[^0-9.-]/g, '');
  if (!/\d/.test(text)) return NaN;
  const number = Number(text);
  return Number.isInteger(number) ? number : NaN;
}

export const list = (value) =>
  str(value)
    .split(/[\n,;|]+/)
    .map((part) => part.trim())
    .filter(Boolean);

export const norm = (text) => str(text).toLowerCase();
