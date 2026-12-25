// JazzCash hosted checkout ("Page Redirection"): one JazzCash page where the shopper pays by card, JazzCash wallet or at a shop (voucher).
//
// How it works: we build a form of pp_ fields signed with the store's Integrity Salt; the shopper's browser posts it to JazzCash;
// JazzCash posts the signed result back to our return address (and, if set up in their portal, to the IPN address).
// A result counts only when its own pp_SecureHash checks out against our Integrity Salt, so nobody can fake a "paid" answer.
//
// !! Written from JazzCash's published integration pattern (field names, HMAC-SHA256 over the salt and the sorted non-empty
// !! pp_ values joined with "&", response code 000 = success, the sandbox and live form addresses). It has NOT been checked
// !! against JazzCash's official integration guide or a sandbox account. Everything that depends on that wording is in this
// !! file (FORMS, checkoutFields, the code lists at the bottom). Fix it here and run tests/unit/jazzcash.test.mjs.

export const FORMS = {
  test: 'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
  live: 'https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/',
};
export const formUrl = (cfg) => cfg.settings?.form_url || FORMS[cfg.mode] || FORMS.test;

const enc = new TextEncoder();
// Uppercase hex HMAC-SHA256 (works the same in Workers and in Node).
async function hmacHex(key, message) {
  const importKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', importKey, enc.encode(message)));
  return [...sig]
    .map((item) => item.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

// salt & value of every non-empty pp_ field (pp_SecureHash itself left out), in the alphabetical order of the field names.
export const hashBase = (salt, fields) =>
  [
    salt,
    ...Object.keys(fields)
      .filter(
        (key) =>
          key.startsWith('pp') &&
          key !== 'pp_SecureHash' &&
          fields[key] !== '' &&
          fields[key] != null,
      )
      .sort()
      .map((field) => String(fields[field])),
  ].join('&');
export const sign = (salt, fields) => hmacHex(salt, hashBase(salt, fields));
export async function verify(salt, fields) {
  const given = String(fields?.pp_SecureHash || '').toUpperCase();
  if (!given || !salt) return false;
  const want = await sign(salt, fields);
  if (want.length !== given.length) return false;
  let diff = 0; // compare without stopping at the first difference
  for (let index = 0; index < want.length; index++)
    diff |= want.charCodeAt(index) ^ given.charCodeAt(index);
  return diff === 0;
}

// JazzCash reads times as yyyyMMddHHmmss in Pakistan time (UTC+5).
export const stamp = (inv) =>
  new Date(inv.getTime() + 5 * 3600 * 1000).toISOString().replace(/\D/g, '').slice(0, 14);

// The signed form for one payment. `order` = { ref, amount (rupees), number, description }.
export async function checkoutFields(
  cfg,
  order,
  { returnUrl, now = new Date(), expireHours = 72 },
) {
  const object = {
    pp_Version: '1.1',
    pp_Language: 'EN',
    pp_MerchantID: cfg.creds.merchant_id,
    pp_SubMerchantID: '',
    pp_Password: cfg.creds.password,
    pp_BankID: 'TBANK',
    pp_ProductID: 'RETL',
    pp_TxnRefNo: order.ref,
    pp_Amount: String(Math.round(order.amount * 100)), // in paisa
    pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: stamp(now),
    pp_BillReference: order.number.replace(/[^A-Za-z0-9]/g, ''),
    pp_Description: String(order.description || `Order ${order.number}`)
      .replace(/[^A-Za-z0-9 .,-]/g, '')
      .slice(0, 100),
    pp_TxnExpiryDateTime: stamp(new Date(now.getTime() + expireHours * 3600 * 1000)),
    pp_ReturnURL: returnUrl,
    ppmpf_1: '1',
    ppmpf_2: '2',
    ppmpf_3: '3',
    ppmpf_4: '4',
    ppmpf_5: '5',
  };
  object.pp_SecureHash = await sign(cfg.creds.integrity_salt, object);
  return object;
}

// What came back: { valid, ref, amount (paisa), code, message, state: 'paid' | 'pending' | 'failed' }.
export async function readResult(cfg, fields) {
  const currentFields = fields || {};
  const valid = await verify(cfg.creds.integrity_salt, currentFields);
  const code = String(currentFields.pp_ResponseCode ?? '');
  return {
    valid,
    ref: String(currentFields.pp_TxnRefNo || ''),
    amount: String(currentFields.pp_Amount || ''),
    code,
    message: String(currentFields.pp_ResponseMessage || ''),
    state: !valid
      ? 'failed'
      : CODES_PAID.includes(code)
        ? 'paid'
        : CODES_PENDING.includes(code)
          ? 'pending'
          : 'failed',
  };
}
const CODES_PAID = ['000']; // "Thank you for Using JazzCash, Your transaction was successful."
const CODES_PENDING = ['124', '157']; // waiting for the shopper / being processed
