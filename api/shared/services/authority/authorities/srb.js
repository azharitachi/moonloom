// SRB, the Sindh Revenue Board. Follows its POS API (cloud). The guide could only be partly read: the request follows its published
// example, the answer is read leniently, and credit notes are not sent (their format is not published where we could see it).
import { commonFail, digits, MOCK_POS, near, need, SetupError, str } from '../common.js';

const URL_ = 'https://pos.srb.gos.pk/ePOSGateway/v1/SalesInvoiceService.api';
const PAY = { cash: 'Cash', card: 'Card', mixed: 'Cash' };
const pick = (innerIndex, re) => {
  const key = Object.keys(innerIndex).find((name) => re.test(name));
  return key ? innerIndex[key] : undefined;
};

export default {
  code: 'srb',
  province: 'sindh',
  short: 'SRB',
  name: 'Sindh Revenue Board',
  secretLabel: 'POS password',
  needsUsername: true,
  needsPct: false,
  credits: false,
  posHelp: 'The POS ID SRB issued for this outlet',
  secretHelp: 'The POS user name and password SRB issued.',
  checkPosId: (value) =>
    /^\d{1,12}$/.test(value) ? null : 'The SRB POS ID is a number, for example 674',

  url: () => URL_,
  headers: () => ({}),

  build(item, { creds, tax }) {
    if (item.refUsin)
      throw new SetupError(
        "SRB's credit-note format is not confirmed yet. Record this return in the SRB portal, then press Dismiss.",
      );
    const pos = Number(creds.pos_id);
    if (!Number.isInteger(pos) || pos <= 0)
      throw new SetupError('SRB needs the POS ID (digits only) under Admin → Tax authority.');
    need(
      creds.username && creds.secret,
      'The SRB POS user name and password are not set. Add them under Admin → Tax authority.',
    );
    need(tax.registrationNo, 'Enter the NTN under Admin → Sales tax first.');
    return {
      kind: 'invoice',
      body: {
        posId: pos,
        pos_user: creds.username,
        pos_pass: creds.secret,
        name: str(tax.businessName || 'Business', 100),
        ntn: String(tax.registrationNo).replace(/[-\s]/g, ''),
        invoiceDateTime: item.dateTime,
        invoiceType: 1,
        invoiceId: item.usin,
        rateValue: item.rate,
        saleValue: item.saleValue,
        taxAmount: item.tax,
        discountAmount: item.discount,
        netAmount: item.total,
        modeOfPay: PAY[item.payment] || 'Cash',
        consumerName: str(item.buyer, 100) || 'N/A',
        consumerNTN: 'N/A',
        address: 'N/A',
        tariffCode: 'N/A',
        extraInf: 'N/A',
      },
    };
  },

  verdict(res) {
    const innerIndex = res.json || {};
    const bad = commonFail(res);
    if (bad) return bad;
    const qr = pick(innerIndex, /^qr/i);
    const code = pick(innerIndex, /^res.?code$/i);
    const number = pick(innerIndex, /(?:srb.*inv.*id.*|invoice.*(?:no|number|id))$/i);
    if ((code === undefined || String(code) === '00') && (qr || number))
      return {
        ok: true,
        number: String(number || String(qr).split(/[=/]/).pop()),
        qr: qr ? String(qr) : null,
      };
    return {
      ok: false,
      code: String(code ?? res.status),
      message: str(
        pick(innerIndex, /^res.?(msg|message|desc)/i) ||
          innerIndex.message ||
          `SRB answered with an unexpected reply (HTTP ${res.status}).`,
        300,
      ),
    };
  },

  async mock(_kind, _h, value, seen, error) {
    const object = { pos: MOCK_POS, secret: 'mock', username: 'mock', ...error };
    const fail = (match) => ({ status: 200, json: { resCode: '01', resMsg: match } });
    if (value.pos_user !== object.username || value.pos_pass !== object.secret)
      return fail('Invalid POS credentials');
    if (Number(value.posId) !== Number(object.pos)) return fail('POS is not registered');
    for (const item of [
      'name',
      'ntn',
      'invoiceDateTime',
      'invoiceType',
      'invoiceId',
      'rateValue',
      'saleValue',
      'taxAmount',
      'netAmount',
    ])
      if (value[item] === undefined || value[item] === '') return fail(`${item} is required`);
    if (
      !near(
        Number(value.saleValue) + Number(value.taxAmount) - Number(value.discountAmount || 0),
        value.netAmount,
      )
    )
      return fail('netAmount does not match');
    if (await seen(value.invoiceId)) return fail('invoiceId must be unique per POS');
    const id = `B${digits(18)}`;
    return {
      status: 200,
      json: {
        resCode: '00',
        srbInvoceId: id,
        QRCodeLink: `https://apps.srb.gos.pk/InvoiceVerification/MobileInvoiceStatus.jsp?invoiceVerif=${id}`,
      },
    };
  },
};
