// KPRA, the Khyber Pakhtunkhwa Revenue Authority. Follows its RIMS API page (invoice and credit note endpoints).
import { commonFail, digits, MOCK_POS, money2, near, need, str } from '../common.js';

const BASE = 'https://kpra.gov.pk/api';
const PAY = { cash: 1, card: 2, mixed: 1 };

export default {
  code: 'kpra',
  province: 'kpk',
  short: 'KPRA',
  name: 'Khyber Pakhtunkhwa Revenue Authority',
  secretLabel: 'Key',
  needsUsername: false,
  needsPct: false,
  credits: true,
  posHelp: 'The POS ID from the KPRA POS Registration Portal',
  secretHelp: 'The key downloaded next to the POS ID in My Business.',
  checkPosId: (value) =>
    /^[A-Za-z0-9_-]{1,40}$/.test(value)
      ? null
      : 'The KPRA POS ID has letters, digits, - or _ only, for example K123456',

  url: (_mode, kind) => `${BASE}/${kind === 'credit' ? 'kpra-credit-note' : 'rims-integration'}`,
  headers: () => ({}),

  build(item, { creds, tax }) {
    need(creds.pos_id, 'KPRA needs the POS ID under Admin → Tax authority.');
    need(
      creds.secret,
      'The KPRA key is not set. Add it under Admin → Tax authority, then press Send again.',
    );
    const ntn = need(tax.registrationNo, 'Enter the NTN under Admin → Sales tax first.');
    const amount = money2(item.total - item.tax);
    const base = { ntn: String(ntn), pos_id: creds.pos_id, key: creds.secret };
    if (item.refUsin)
      return {
        kind: 'credit',
        body: {
          ...base,
          invoice_no: item.refUsin,
          credit_note_no: item.usin,
          note_type: 'partial',
          reason: str(item.reason, 255),
          amount,
          tax_rate: item.rate,
          tax_amount: item.tax,
          total_amount: item.total,
          note_date: item.dateTime,
        },
      };
    return {
      kind: 'invoice',
      body: {
        ...base,
        invoice_no: item.usin,
        amount,
        tax_rate: item.rate,
        tax_amount: item.tax,
        total_amount: item.total,
        date_time: item.dateTime,
        payment_mode: PAY[item.payment] || 1,
      },
    };
  },

  verdict(res, item, creds) {
    const innerIndex = res.json || {};
    const bad = commonFail(res);
    if (bad) return bad;
    const data = innerIndex.data || {};
    const qr = `${BASE}/?pos_id=${encodeURIComponent(creds.pos_id)}&invoice_no=${encodeURIComponent(item.refUsin || item.usin)}`;
    // 409: KPRA already has it (an earlier try got through but its answer was lost), so it counts as sent
    if ([200, 201].includes(res.status) || res.status === 409)
      return {
        ok: true,
        number: String(
          data.transaction_id ?? data.credit_note_id ?? innerIndex.transaction_id ?? item.usin,
        ),
        qr,
      };
    return {
      ok: false,
      code: String(res.status),
      message: str(innerIndex.message || `KPRA answered with HTTP ${res.status}.`, 300),
    };
  },

  async mock(kind, _h, value, seen, error) {
    const object = { pos: MOCK_POS, secret: 'mock', ...error };
    const bad = (match) => ({ status: 400, json: { status: 400, message: match } });
    if (value.pos_id !== object.pos || value.key !== object.secret || !value.ntn)
      return { status: 401, json: { status: 401, message: 'Invalid credentials' } };
    const num = (key) => typeof value[key] === 'number' && Number.isFinite(value[key]);
    if (kind === 'credit') {
      if (!value.invoice_no || !value.credit_note_no) return bad('Missing field');
      for (const item of ['amount', 'tax_rate', 'tax_amount', 'total_amount'])
        if (!num(item) || value[item] < 0) return bad(`Invalid ${item}`);
      if (!(await seen(value.invoice_no)))
        return {
          status: 404,
          json: { status: 404, message: 'Original invoice not found for this branch' },
        };
      if (await seen(value.credit_note_no))
        return { status: 200, json: { status: 200, message: 'Credit note already recorded' } };
      return {
        status: 201,
        json: {
          status: 201,
          message: 'Credit note created successfully.',
          data: {
            credit_note_id: Number(digits(6)),
            transaction_id: Number(digits(7)),
            invoice_no: value.invoice_no,
            credit_note_no: value.credit_note_no,
          },
        },
      };
    }
    if (
      !value.invoice_no ||
      String(value.invoice_no).length > 50 ||
      !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(String(value.date_time || ''))
    )
      return bad('Bad Request');
    for (const item of ['amount', 'tax_rate', 'tax_amount', 'total_amount'])
      if (!num(item) || value[item] < 0) return bad(`Invalid ${item}`);
    if (!(value.amount > 0 && value.total_amount > 0 && value.tax_rate <= 100))
      return bad('Bad Request');
    if (!near(value.amount + value.tax_amount, value.total_amount))
      return bad('Amounts do not add up');
    if (await seen(value.invoice_no))
      return { status: 409, json: { status: 409, message: 'Duplicate invoice' } };
    return {
      status: 201,
      json: {
        status: 201,
        message: 'Invoice created successfully.',
        data: {
          transaction_id: Number(digits(7)),
          invoice_no: value.invoice_no,
          pos_id: value.pos_id,
          date_time: value.date_time,
        },
      },
    };
  },
};
