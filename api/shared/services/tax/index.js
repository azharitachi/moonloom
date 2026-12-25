// Sales tax for a store: none, federal (FBR, goods) or provincial (services, by province).
// The mode and province are chosen once, when the store is set up in the Console. The owner then edits the rate
// (rates change with every Finance Act) and whether shelf prices already contain the tax.
import { badRequest } from '../../lib/http.js';
import { nowIso } from '../../lib/ids.js';
import { cached } from '../../lib/memo.js';

export const MODES = ['none', 'federal', 'provincial'];

// Standard rates at the time of writing. They are only starting values: confirm them with the authority before filing.
export const PROVINCES = {
  punjab: { name: 'Punjab', authority: 'Punjab Revenue Authority (PRA)', rate: 16 },
  sindh: { name: 'Sindh', authority: 'Sindh Revenue Board (SRB)', rate: 15 },
  kpk: { name: 'Khyber Pakhtunkhwa', authority: 'KP Revenue Authority (KPRA)', rate: 15 },
  balochistan: { name: 'Balochistan', authority: 'Balochistan Revenue Authority (BRA)', rate: 15 },
  ict: {
    name: 'Islamabad Capital Territory',
    authority: 'FBR (Islamabad ICT sales tax on services)',
    rate: 15,
  },
};
export const FEDERAL = { name: 'Federal', authority: 'Federal Board of Revenue (FBR)', rate: 18 };

export const authorityOf = (mode, province) =>
  mode === 'federal' ? FEDERAL : mode === 'provincial' ? PROVINCES[province] || null : null;

const OFF = {
  mode: 'none',
  province: null,
  rate: 0,
  includes: true,
  taxShipping: false,
  registrationNo: '',
  businessName: '',
  authority: '',
  label: '',
};

export function shape(result) {
  if (!result || !MODES.includes(result.mode) || result.mode === 'none') return { ...OFF };
  const authority = authorityOf(result.mode, result.province);
  if (!authority) return { ...OFF };
  return {
    mode: result.mode,
    province: result.mode === 'provincial' ? result.province : null,
    rate: Number(result.rate) >= 0 ? Number(result.rate) : authority.rate,
    includes: !!Number(result.prices_include_tax ?? 1),
    taxShipping: !!Number(result.tax_shipping),
    registrationNo: result.registration_no || '',
    businessName: result.business_name || '',
    authority: authority.authority,
    label: result.mode === 'federal' ? 'Sales tax' : `${authority.name} sales tax`,
  };
}

export const getConfig = (db) =>
  cached(db, 'tax-config', async () => {
    let result = null;
    try {
      result = await db.first('SELECT * FROM store_tax WHERE id = 1');
    } catch {
      /* table not created yet */
    }
    return shape(result);
  });

const pct = (value, name) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 50)
    throw badRequest(`${name} must be between 0 and 50`);
  return Math.round(number * 100) / 100;
};
const clip = (value, name, max) => {
  const text = value == null ? '' : String(value).trim();
  if (text.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return text || null;
};

// What the owner may change in the admin: the rate and how it is applied. The mode and province belong to the Console.
export async function saveSettings(db, body = {}) {
  const cur = await getConfig(db);
  if (cur.mode === 'none') throw badRequest('Sales tax is not turned on for this store.');
  const next = {
    rate: body.rate === undefined || body.rate === '' ? cur.rate : pct(body.rate, 'The rate'),
    includes: body.includes === undefined ? cur.includes : !!body.includes,
    taxShipping: body.taxShipping === undefined ? cur.taxShipping : !!body.taxShipping,
    registrationNo:
      body.registrationNo === undefined
        ? cur.registrationNo || null
        : clip(body.registrationNo, 'Registration number', 40),
    businessName:
      body.businessName === undefined
        ? cur.businessName || null
        : clip(body.businessName, 'Business name', 120),
  };
  await db.run(
    'UPDATE store_tax SET rate = ?, prices_include_tax = ?, tax_shipping = ?, registration_no = ?, business_name = ?, updated_at = ? WHERE id = 1',
    [
      next.rate,
      next.includes ? 1 : 0,
      next.taxShipping ? 1 : 0,
      next.registrationNo,
      next.businessName,
      nowIso(),
    ],
  );
  return getConfig(db);
}

// A product's own rate (empty = the store rate; 0 = exempt).
export function cleanProductRate(tax_rate) {
  if (tax_rate === undefined || tax_rate === null || tax_rate === '') return null;
  return pct(tax_rate, 'The tax rate');
}

const round = (number) => Math.round(number);

// lines: [{ amount, rate? }] (amount = price x qty before any discount). discount: money off the whole bill, spread over the lines.
// Returns the tax per line, on shipping, and the total. When prices include tax the total does not change.
export function compute(cfg, lines, { discount = 0, shipping = 0 } = {}) {
  if (!cfg || cfg.mode === 'none')
    return { tax: 0, lines: lines.map(() => ({ rate: null, tax: 0 })), shippingTax: 0, added: 0 };
  const gross = lines.reduce((total, line) => total + line.amount, 0);
  const off = Math.min(Math.max(0, discount), gross);
  let left = off;
  const out = lines.map((line, index) => {
    const share =
      index === lines.length - 1 ? left : gross > 0 ? round((off * line.amount) / gross) : 0;
    left -= share;
    const net = Math.max(0, line.amount - share);
    const rate = line.rate == null ? cfg.rate : Number(line.rate);
    const tax = cfg.includes ? round((net * rate) / (100 + rate)) : round((net * rate) / 100);
    return { rate, tax };
  });
  const shippingTax =
    cfg.taxShipping && shipping > 0
      ? cfg.includes
        ? round((shipping * cfg.rate) / (100 + cfg.rate))
        : round((shipping * cfg.rate) / 100)
      : 0;
  const tax = out.reduce((total, item) => total + item.tax, 0) + shippingTax;
  return { tax, lines: out, shippingTax, added: cfg.includes ? 0 : tax };
}

// Frozen on the order so a later rate change never rewrites an old receipt.
export const noteOf = (cfg) =>
  cfg.mode === 'none'
    ? null
    : JSON.stringify({
        mode: cfg.mode,
        province: cfg.province,
        authority: cfg.authority,
        label: cfg.label,
        rate: cfg.rate,
        registrationNo: cfg.registrationNo || undefined,
        businessName: cfg.businessName || undefined,
      });

// The tax collected between two dates, by day and by rate.
export async function report(db, { from, to } = {}) {
  const where = ["status NOT IN ('cancelled', 'returned')", 'tax > 0'];
  const params = [];
  if (from) {
    where.push('created_at >= ?');
    params.push(from);
  }
  if (to) {
    where.push('created_at < ?');
    params.push(to);
  }
  const rows = await db.all(
    `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS orders, SUM(total) AS sales, SUM(tax) AS tax
     FROM orders WHERE ${where.join(' AND ')} GROUP BY substr(created_at, 1, 10) ORDER BY day DESC LIMIT 400`,
    params,
  );
  const days = rows.map((row) => ({
    day: row.day,
    orders: Number(row.orders),
    sales: Number(row.sales),
    tax: Number(row.tax),
  }));
  return {
    days,
    orders: days.reduce((total, day) => total + day.orders, 0),
    sales: days.reduce((total, day) => total + day.sales, 0),
    tax: days.reduce((total, day) => total + day.tax, 0),
  };
}

// Prices a cart: the lines with the rate that was used, the tax, and what it adds to the total.
export function assess(cfg, lines, { discount = 0, shipping = 0 } = {}) {
  const currentCompute = compute(
    cfg,
    lines.map((line) => ({ amount: line.price * line.qty, rate: line.tax_rate })),
    { discount, shipping },
  );
  return {
    lines: lines.map((line, index) => ({
      ...line,
      tax_rate: cfg.mode === 'none' ? null : currentCompute.lines[index].rate,
    })),
    tax: currentCompute.tax,
    added: currentCompute.added,
    included: cfg.includes,
    note: noteOf(cfg),
  };
}
