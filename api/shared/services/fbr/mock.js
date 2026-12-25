// A small stand-in for FBR's Digital Invoicing gateway, built into Moonloom. It answers in FBR's own JSON and enforces the rules we
// can read in the documentation (required fields, 7/13-digit numbers, credit-note limits). Passing it does not prove FBR will accept
// an invoice: the sandbox scenarios do. It exists so the whole flow can be built and tested before a token is available.
import { PROVINCES, RATES, SALE_TYPES, SAMPLE_HS, SCENARIOS, UOMS, MOCK_TOKEN } from './rules.js';

// every sale type FBR's own test scenarios use (steel, ship breakers, cotton ginners ...), not just the ones a shop sells
const KNOWN_SALE_TYPES = [
  ...new Set([
    ...SALE_TYPES,
    ...SCENARIOS.map((scenario) => scenario.sale_type ?? scenario[2]).filter(Boolean),
  ]),
];

const DAY = 86400000;
let last = 0;
const isDate = (invoiceDate) =>
  /^\d{4}-\d{2}-\d{2}$/.test(invoiceDate || '') && !Number.isNaN(Date.parse(invoiceDate));
const num = (value) => typeof value === 'number' && Number.isFinite(value);
const blank = (value) => value === undefined || value === null || String(value).trim() === '';

function fail(code, error, itemSNo) {
  return { code, error, itemSNo };
}

// Returns the first problem found, or null. `original` is the invoice a credit note points at (looked up by the caller).
export function check(inv, original) {
  const text = String(inv?.invoiceType || '');
  if (!['Sale Invoice', 'Debit Note'].includes(text)) return fail('0003', 'Invalid invoice type');
  if (!isDate(inv.invoiceDate))
    return fail('0005', 'Invoice date is missing or not in the format YYYY-MM-DD');
  if (!/^(\d{7}|\d{13})$/.test(String(inv.sellerNTNCNIC || '')))
    return fail('0108', 'Seller registration number is not 7 digits (NTN) or 13 digits (CNIC)');
  if (blank(inv.sellerBusinessName) || blank(inv.sellerAddress))
    return fail('0001', 'Seller details are missing');
  const prov = PROVINCES.map((province) => province.toLowerCase());
  if (!prov.includes(String(inv.sellerProvince || '').toLowerCase()))
    return fail('0001', 'Seller province is not valid');
  if (!['Registered', 'Unregistered'].includes(inv.buyerRegistrationType))
    return fail('0053', 'Invalid buyer registration type');
  if (blank(inv.buyerBusinessName)) return fail('0010', 'Buyer business name is missing');
  if (!prov.includes(String(inv.buyerProvince || '').toLowerCase()))
    return fail('0009', 'Buyer province is not valid');
  if (inv.buyerRegistrationType === 'Registered') {
    if (!/^(\d{7}|\d{13})$/.test(String(inv.buyerNTNCNIC || '')))
      return fail('0002', 'Invalid buyer registration number');
    if (inv.buyerNTNCNIC === inv.sellerNTNCNIC)
      return fail('0058', 'Buyer and seller registration numbers are the same');
  }
  if (!Array.isArray(inv.items) || !inv.items.length) return fail('0041', 'There are no items');
  const hs = new Set(SAMPLE_HS.map(([item]) => item));
  for (const [key, it] of inv.items.entries()) {
    const content = String(key + 1);
    if (blank(it.hsCode)) return fail('0044', 'HS code is missing', content);
    if (blank(it.saleType)) return fail('0013', 'Sale type is missing', content);
    if (
      !KNOWN_SALE_TYPES.some(
        (knownSaleType) => knownSaleType.toLowerCase() === String(it.saleType).toLowerCase(),
      )
    )
      return fail('0052', `The sale type "${it.saleType}" is not one FBR knows`, content);
    if (blank(it.rate)) return fail('0046', 'Rate is missing', content);
    if (!RATES.some((rate) => rate.desc === it.rate))
      return fail('0046', `Rate "${it.rate}" is not one FBR knows`, content);
    if (blank(it.uoM)) return fail('0096', 'Unit of measure is missing', content);
    if (!UOMS.includes(it.uoM))
      return fail('0099', 'The unit of measure does not match the HS code', content);
    if (!hs.has(it.hsCode) && !/^\d{4}\.\d{4}$/.test(String(it.hsCode)))
      return fail('0052', 'HS code is not valid', content);
    for (const [name, item] of [
      ['quantity', '0018'],
      ['totalValues', '0021'],
      ['valueSalesExcludingST', '0022'],
      ['salesTaxApplicable', '0019'],
      ['salesTaxWithheldAtSource', '0024'],
    ])
      if (!num(it[name])) return fail(item, `${name} is missing or not a number`, content);
    for (const item of [
      'quantity',
      'totalValues',
      'valueSalesExcludingST',
      'salesTaxApplicable',
      'salesTaxWithheldAtSource',
    ])
      if (
        Math.round(it[item] * 100) !== it[item] * 100 &&
        Math.abs(it[item] * 100 - Math.round(it[item] * 100)) > 1e-6
      )
        return fail('0300', `${item} can have at most 2 decimals`, content);
    if (it.quantity <= 0 || it.valueSalesExcludingST < 0)
      return fail('0018', 'Quantity and value must be positive', content);
    if (it.salesTaxWithheldAtSource !== 0 && it.salesTaxWithheldAtSource !== it.salesTaxApplicable)
      return fail('0008', 'Sales tax withheld must be zero or equal to sales tax', content);
    const result = Number(String(it.rate).replace('%', '')) || 0;
    if (Math.abs(it.salesTaxApplicable - it.valueSalesExcludingST * (result / 100)) > 1.01)
      return fail('0019', 'Sales tax does not match the rate and the value', content);
  }
  if (text === 'Debit Note') {
    if (blank(inv.invoiceRefNo))
      return fail('0026', 'A debit/credit note needs the number of the original invoice');
    if (!original) return fail('0027', 'The original invoice was not found');
    if (inv.invoiceDate < original.date)
      return fail('0029', 'The note date cannot be earlier than the original invoice date');
    if ((Date.parse(inv.invoiceDate) - Date.parse(original.date)) / DAY > 180)
      return fail('0028', 'A note must be issued within 180 days of the original invoice');
    if (original.credited) return fail('0064', 'This invoice has already been credited once');
    const sum = inv.items.reduce((total, it) => total + it.totalValues, 0);
    if (sum > original.total + 0.01)
      return fail('0030', 'The note is for more than the original invoice');
  }
  return null;
}

const invalid = (item) => ({
  validationResponse: {
    statusCode: '01',
    status: 'Invalid',
    errorCode: item.code,
    error: item.error,
    invoiceStatuses: item.itemSNo
      ? [
          {
            itemSNo: item.itemSNo,
            statusCode: '01',
            status: 'Invalid',
            invoiceNo: null,
            errorCode: item.code,
            error: item.error,
          },
        ]
      : null,
  },
});

// path: post | validate | ref/<name>. Returns { status, json } like an HTTP reply. Throws when "down".
export async function gateway(db, { path, token, body, query, down }) {
  if (down) throw new Error('The mock FBR is switched to "unreachable"');
  if (token !== MOCK_TOKEN) return { status: 401, json: { message: 'Unauthorized access' } };
  if (path.startsWith('ref/')) {
    const text = path.slice(4);
    const lowerCase = String(query?.q || '').toLowerCase();
    if (text === 'provinces')
      return {
        status: 200,
        json: PROVINCES.map((province, index) => ({
          stateProvinceCode: index + 1,
          stateProvinceDesc: province,
        })),
      };
    if (text === 'saletypes')
      return {
        status: 200,
        json: SALE_TYPES.map((saleType, index) => ({
          transactioN_TYPE_ID: index + 1,
          transactioN_DESC: saleType,
        })),
      };
    if (text === 'uom')
      return {
        status: 200,
        json: UOMS.map((uom, index) => ({ uoM_ID: index + 1, description: uom })),
      };
    if (text === 'rates')
      return {
        status: 200,
        json: RATES.map((rate, index) => ({
          ratE_ID: index + 1,
          ratE_DESC: rate.desc,
          ratE_VALUE: rate.value,
        })),
      };
    if (text === 'hs')
      return {
        status: 200,
        json: SAMPLE_HS.filter(
          ([item, data]) => !lowerCase || `${item} ${data}`.toLowerCase().includes(lowerCase),
        ).map(([item, data]) => ({ hS_CODE: item, description: data })),
      };
    return { status: 404, json: { message: 'Unknown list' } };
  }
  let original = null;
  if (body?.invoiceType === 'Debit Note' && body.invoiceRefNo) {
    const row = await db.first(
      `SELECT i.invoice_number, i.total, i.request, (SELECT COUNT(*) FROM fbr_invoices n WHERE n.kind = 'note' AND n.status = 'posted' AND n.ref_invoice_number = i.invoice_number) AS credited
       FROM fbr_invoices i WHERE i.kind = 'sale' AND i.invoice_number = ? AND i.env = 'mock'`,
      [body.invoiceRefNo],
    );
    if (row) {
      let date = '';
      try {
        date = JSON.parse(row.request).invoiceDate;
      } catch {
        /* keep empty */
      }
      original = { date, total: Number(row.total), credited: Number(row.credited) > 0 };
    }
  }
  const currentCheck = check(body, original);
  if (currentCheck) return { status: 200, json: invalid(currentCheck) };
  const ok = (extra) => ({
    ...extra,
    validationResponse: {
      statusCode: '00',
      status: 'Valid',
      error: '',
      invoiceStatuses: body.items.map((_, index) => ({
        itemSNo: String(index + 1),
        statusCode: '00',
        status: 'Valid',
        ...(path === 'post' ? { invoiceNo: `${extra.invoiceNumber}-${index + 1}` } : {}),
        errorCode: path === 'post' ? '' : null,
        error: '',
      })),
    },
  });
  if (path === 'validate') return { status: 200, json: ok({}) };
  last = Math.max(Date.now(), last + 1); // never the same number twice, even in the same millisecond
  const invoiceNumber = `${body.sellerNTNCNIC}DI${last}`;
  return {
    status: 200,
    json: ok({ invoiceNumber, dated: new Date().toISOString().replace('T', ' ').slice(0, 19) }),
  };
}
