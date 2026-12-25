// Product options. Size and Colour (the two standard options) have their own columns on a variant. Every other option the
// seller adds (Material, Style, ...) is stored as one small JSON object per variant: {"material": "Cotton"}.

export const MAX_EXTRA_OPTIONS = 30;
const OPTION_VALUE_MAX = 40;
const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const parseExtra = (raw) => {
  if (raw && typeof raw === 'object') return clean(raw);
  try {
    return clean(JSON.parse(raw || '{}'));
  } catch {
    return {};
  }
};

function clean(object) {
  const out = {};
  if (!object || typeof object !== 'object' || Array.isArray(object)) return out;
  for (const [key, val] of Object.entries(object)) {
    const text = typeof val === 'string' ? val.trim() : typeof val === 'number' ? String(val) : '';
    if (KEY.test(key) && text) out[key] = text.slice(0, OPTION_VALUE_MAX);
  }
  return out;
}

// Request body -> clean object. keys = the option keys the store has (others are dropped).
export const extraFromInput = (raw, keys) => {
  const all = parseExtra(raw);
  if (!keys) return all;
  const allowed = new Set(keys);
  return Object.fromEntries(Object.entries(all).filter(([key]) => allowed.has(key)));
};

export const extraJson = (obj) => JSON.stringify(parseExtra(obj));

// Stable text for "same variant?" comparisons.
export const extraSignature = (obj) =>
  Object.entries(parseExtra(obj))
    .sort(([right], [second]) => right.localeCompare(second))
    .map(([key, text]) => `${key}=${text.toLowerCase()}`)
    .join('&');

// "Black / M / Cotton": the standard options, then the extras (in the order the seller listed them). "Standard" is left out.
export function optionText(row, extraDefs = null, { sizeFirst = false, glue = ' / ' } = {}) {
  const extra = parseExtra(row.extra);
  const order = extraDefs ? extraDefs.map((extraDef) => extraDef.key) : Object.keys(extra).sort();
  const extras = order.map((item) => extra[item]).filter(Boolean);
  const std = sizeFirst ? [row.size, row.color] : [row.color, row.size];
  return [...std, ...extras].filter((item) => item && item !== 'Standard').join(glue);
}

// Rows from SQL carry `extra` as text: turn it into an object.
export const withExtra = (row) => (row ? { ...row, extra: parseExtra(row.extra) } : row);
