import qrcode from 'qrcode-generator';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';

// FBR's QR: version 2 (25 x 25 modules) holding the invoice number, printed 1 x 1 inch.
function Qr({ text, label = 'FBR invoice QR code', id = 'receipt-qr' }) {
  // FBR's is version 2 (just the invoice number); a verification link needs more room, so the size is chosen automatically
  const currentQrcode = qrcode(text.length > 20 ? 0 : 2, 'M');
  currentQrcode.addData(text);
  currentQrcode.make();
  const moduleCount = currentQrcode.getModuleCount();
  const cells = [];
  for (let counter = 0; counter < moduleCount; counter++)
    for (let currentCounter = 0; currentCounter < moduleCount; currentCounter++)
      if (currentQrcode.isDark(counter, currentCounter))
        cells.push(
          <rect
            key={`${currentCounter}-${counter}`}
            x={currentCounter}
            y={counter}
            width="1"
            height="1"
          />,
        );
  return (
    <svg
      className="rc-qr"
      viewBox={`-1 -1 ${moduleCount + 2} ${moduleCount + 2}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      data-testid={id}
    >
      <rect x="-1" y="-1" width={moduleCount + 2} height={moduleCount + 2} fill="#fff" />
      {cells}
    </svg>
  );
}

function Fbr({ f: item }) {
  if (!item || !item.enabled) return null;
  return (
    <div className="rc-fbr" data-testid="receipt-fbr">
      {item.status === 'posted' ? (
        <>
          <Qr text={item.invoice_number} />
          <div className="rc-fbr-no" data-testid="receipt-fbr-no">
            FBR invoice {item.invoice_number}
          </div>
          {item.pos_id && <div>POS ID {item.pos_id}</div>}
          {item.mock && <div className="rc-fbr-test">Practice invoice, not sent to FBR</div>}
        </>
      ) : item.status === 'rejected' ? (
        <div data-testid="receipt-fbr-state">FBR invoice not issued. Ask the owner.</div>
      ) : (
        <div data-testid="receipt-fbr-state">FBR invoice number pending</div>
      )}
      {(item.credit_notes || [])
        .filter((credit_note) => credit_note.invoice_number)
        .map((credit_note) => (
          <div key={credit_note.refund_id}>Credit note {credit_note.invoice_number}</div>
        ))}
    </div>
  );
}

// The provincial authority's invoice (PRA, SRB or KPRA): its number and a QR that opens its verification page.
function Authority({ a: value }) {
  if (!value || !value.enabled) return null;
  return (
    <div className="rc-fbr" data-testid="receipt-authority">
      {value.status === 'posted' ? (
        <>
          {value.qr_url && (
            <Qr
              text={value.qr_url}
              label={`${value.authority} invoice QR code`}
              id="receipt-authority-qr"
            />
          )}
          <div className="rc-fbr-no" data-testid="receipt-authority-no">
            {value.authority} invoice {value.invoice_number}
          </div>
          {value.usin && value.usin !== value.invoice_number && <div>Ref {value.usin}</div>}
          {value.mock && (
            <div className="rc-fbr-test">Practice invoice, not sent to {value.authority}</div>
          )}
        </>
      ) : value.status === 'rejected' ? (
        <div data-testid="receipt-authority-state">
          {value.authority} invoice not issued. Ask the owner.
        </div>
      ) : (
        <div data-testid="receipt-authority-state">{value.authority} invoice number pending</div>
      )}
      {(value.credit_notes || [])
        .filter((credit_note) => credit_note.invoice_number)
        .map((credit_note) => (
          <div key={credit_note.refund_id}>Credit note {credit_note.invoice_number}</div>
        ))}
    </div>
  );
}

const LABEL = { cash: 'Cash', card: 'Card', wallet: 'Wallet' };

// The printed slip. Printing shows only this (see .pos-receipt in pos.css). paper: 58mm | 80mm | a4
export default function Receipt({ r: result, paper }) {
  if (!result) return null;
  const size = paper || result.paper || '80mm';
  return (
    <div className={`pos-receipt paper-${size}`} data-testid="receipt">
      <div className="rc-head">
        <strong>{result.branch?.name}</strong>
        {result.tax_info?.businessName && <div>{result.tax_info.businessName}</div>}
        {result.tax_info?.registrationNo && (
          <div data-testid="receipt-regno">Tax reg. {result.tax_info.registrationNo}</div>
        )}
        {result.header && <div className="rc-pre">{result.header}</div>}
        {result.branch?.address && <div>{result.branch.address}</div>}
        {result.branch?.phone && <div>{result.branch.phone}</div>}
      </div>
      <div className="rc-meta">
        <div>Receipt {result.order_number}</div>
        <div>{formatDate(result.created_at)}</div>
        <div>Cashier: {result.cashier}</div>
        {result.customer && (
          <div>
            Customer: {result.customer.name}
            {result.customer.phone ? ` · ${result.customer.phone}` : ''}
          </div>
        )}
        {result.prescription && (
          <div data-testid="receipt-rx">
            Prescription: {result.prescription.patient_name} · Dr {result.prescription.doctor_name}
          </div>
        )}
      </div>
      <table className="rc-items">
        <tbody>
          {result.items.map((item) => (
            <tr key={item.id}>
              <td>
                {item.name}
                {item.option ? <small> {item.option}</small> : null}
                <br />
                <small>
                  {item.qty} × {formatPrice(item.price)}
                  {item.refunded_qty ? ` (${item.refunded_qty} returned)` : ''}
                </small>
              </td>
              <td className="num">{formatPrice(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="rc-totals">
        <div>
          <span>Subtotal</span>
          <span>{formatPrice(result.subtotal)}</span>
        </div>
        {(result.discount_note || []).map((item, index) => (
          <div key={index}>
            <span>{item.name}</span>
            <span>−{formatPrice(item.amount)}</span>
          </div>
        ))}
        {result.tax > 0 && (
          <div data-testid="receipt-tax">
            <span>
              {result.tax_info?.label || 'Sales tax'}
              {result.tax_info?.rate != null ? ` (${result.tax_info.rate}%)` : ''}
              {result.tax_included ? ' included' : ''}
            </span>
            <span>{formatPrice(result.tax)}</span>
          </div>
        )}
        {result.fee > 0 && (
          <div data-testid="receipt-fee">
            <span>FBR POS fee</span>
            <span>{formatPrice(result.fee)}</span>
          </div>
        )}
        <div className="rc-total">
          <span>Total</span>
          <span>{formatPrice(result.total)}</span>
        </div>
        {result.payments.map((payment, index) => (
          <div key={index}>
            <span>
              {LABEL[payment.method]}
              {payment.reference ? ` (${payment.reference})` : ''}
            </span>
            <span>{formatPrice(payment.amount)}</span>
          </div>
        ))}
        {result.change_due > 0 && (
          <div>
            <span>Cash given</span>
            <span>{formatPrice(result.tendered)}</span>
          </div>
        )}
        {result.change_due > 0 && (
          <div>
            <span>Change</span>
            <span>{formatPrice(result.change_due)}</span>
          </div>
        )}
        {result.loyalty && (
          <div className="rc-points" data-testid="receipt-points">
            <span>
              Points{result.loyalty.used ? ` used ${result.loyalty.used},` : ''} earned{' '}
              {result.loyalty.earned}
            </span>
            <span>Balance {result.loyalty.balance}</span>
          </div>
        )}
        {result.refunds.map((refund) => (
          <div key={refund.id}>
            <span>Refund ({LABEL[refund.method]})</span>
            <span>−{formatPrice(refund.amount)}</span>
          </div>
        ))}
      </div>
      <Fbr f={result.fbr} />
      <Authority a={result.authority} />
      {result.footer && <div className="rc-foot rc-pre">{result.footer}</div>}
    </div>
  );
}
