// PRA, the Punjab Revenue Authority. Follows its "Software Fiscal Device" specification v1.2 (cloud POST).
import { commonFail, digits, MOCK_POS, near, need, SetupError, str } from '../common.js';

const BASE = 'https://ims.pral.com.pk/ims';
const QR = 'https://reg.pra.punjab.gov.pk/IMSFiscalReport/SearchPOSInvoice_Report.aspx?PRAInvNo=';
const PAY = { cash: 1, card: 2, mixed: 5 };

export default {
  code: 'pra',
  province: 'punjab',
  short: 'PRA',
  name: 'Punjab Revenue Authority',
  secretLabel: 'Token',
  needsUsername: false,
  needsPct: true,
  credits: true,
  posHelp: 'The POS Registration Number from reg.pra.punjab.gov.pk',
  secretHelp:
    'The token shown on the POS Registration screen (POS Details). Production calls only work from a server IP PRA has whitelisted.',
  checkPosId: (value) =>
    /^\d{1,12}$/.test(value) ? null : 'The PRA POS ID is a number, for example 4455',

  url: (mode) => `${BASE}/${mode === 'production' ? 'production' : 'sandbox'}/api/Live/PostData`,
  headers: (token) => ({ Authorization: `Bearer ${token.secret}` }),

  build(item, { creds, pct_code }) {
    const pos = Number(creds.pos_id);
    if (!Number.isInteger(pos) || pos <= 0)
      throw new SetupError(
        'PRA needs the POS Registration Number (digits only) under Admin → Tax authority.',
      );
    need(
      creds.secret,
      'The PRA token is not set. Add it under Admin → Tax authority, then press Send again.',
    );
    const pct = need(
      pct_code,
      'PRA needs a PCT code for the items sold. Enter it under Admin → Tax authority.',
    );
    const type = item.refUsin ? 3 : 1;
    return {
      kind: 'invoice',
      body: {
        InvoiceNumber: '',
        POSID: pos,
        USIN: item.usin,
        ...(item.refUsin ? { RefUSIN: item.refUsin } : {}),
        DateTime: item.dateTime,
        BuyerName: str(item.buyer, 100),
        BuyerPNTN: '',
        BuyerCNIC: '',
        BuyerPhoneNumber: '',
        TotalSaleValue: item.saleValue,
        TotalQuantity: item.qty,
        TotalTaxCharged: item.tax,
        TotalBillAmount: item.total,
        Discount: item.discount,
        FurtherTax: 0,
        PaymentMode: PAY[item.payment] || 1,
        InvoiceType: type,
        Items: item.lines.map((line) => ({
          ItemCode: str(line.productId, 20),
          ItemName: str(line.name, 100),
          PCTCode: pct.replace(/\./g, '').padEnd(8, '0').slice(0, 8),
          Quantity: line.qty,
          TaxRate: line.rate,
          SaleValue: line.saleValue,
          Discount: line.discount,
          FurtherTax: 0,
          TaxCharged: line.tax,
          TotalAmount: line.total,
          InvoiceType: type,
          ...(item.refUsin ? { RefUSIN: item.refUsin } : {}),
        })),
      },
    };
  },

  verdict(res) {
    const innerIndex = res.json || {};
    const bad = commonFail(res);
    if (bad) return bad;
    if (String(innerIndex.Code) === '100' && innerIndex.InvoiceNumber)
      return {
        ok: true,
        number: String(innerIndex.InvoiceNumber),
        qr: QR + encodeURIComponent(innerIndex.InvoiceNumber),
      };
    const errs = Array.isArray(innerIndex.Errors)
      ? innerIndex.Errors.join('; ')
      : innerIndex.Errors
        ? JSON.stringify(innerIndex.Errors)
        : '';
    return {
      ok: false,
      code: String(innerIndex.Code ?? res.status),
      message: str(
        innerIndex.Response ||
          errs ||
          `PRA answered with an unexpected reply (HTTP ${res.status}).`,
        300,
      ),
    };
  },

  // the practice authority: checks what a real one checks (its failure codes are not published, so these are ours)
  async mock(_kind, headers, value, seen, error) {
    const object = { pos: MOCK_POS, secret: 'mock', ...error };
    const fail = (item, msg) => ({
      status: 200,
      json: { InvoiceNumber: null, Code: item, Response: msg, Errors: [msg] },
    });
    if ((headers.authorization || headers.Authorization || '') !== `Bearer ${object.secret}`)
      return { status: 401, json: { message: 'Unauthorized' } };
    if (Number(value.POSID) !== Number(object.pos)) return fail('104', 'POSID is not registered');
    if (!value.USIN || !value.DateTime || !Array.isArray(value.Items) || !value.Items.length)
      return fail('102', 'Required fields are missing');
    if (value.Items.some((Item) => !/^\d{8}$/.test(String(Item.PCTCode || ''))))
      return fail('103', 'PCTCode must be 8 digits');
    const sumTax = value.Items.reduce((total, Item) => total + Number(Item.TaxCharged), 0);
    const sumAmt = value.Items.reduce((total, Item) => total + Number(Item.TotalAmount), 0);
    if (!near(sumTax, value.TotalTaxCharged) || !near(sumAmt, value.TotalBillAmount))
      return fail('105', 'Item totals do not match the invoice totals');
    if (
      !near(
        Number(value.TotalSaleValue) + Number(value.TotalTaxCharged) - Number(value.Discount || 0),
        value.TotalBillAmount,
      )
    )
      return fail('106', 'TotalBillAmount is not TotalSaleValue + tax - discount');
    if (await seen(value.USIN)) return fail('107', 'This USIN was already used');
    if (Number(value.InvoiceType) === 3 && !(await seen(value.RefUSIN)))
      return fail('108', 'RefUSIN was not found');
    return {
      status: 200,
      json: {
        InvoiceNumber: `${object.pos}-${digits(8)}`,
        Code: '100',
        Response: 'Fiscal Invoice Number generated successfully',
        Errors: null,
      },
    };
  },
};
