import { slotText } from '../../lib/slots.js';
import { formatDate, formatPrice, PAYMENT_LABELS } from '../../lib/format.js';
import { variantText } from '../../lib/options.js';
import { RETURN_STATUS } from '../../lib/returns.js';
import OnlinePay from '../orders/OnlinePay.jsx';
import BankDetails from '../orders/BankDetails.jsx';
import PaymentProof from '../orders/PaymentProof.jsx';
import RxStatus from '../rx/RxStatus.jsx';
import { SHIP_LABEL } from '../../lib/courier.js';
import StatusBadge from '../ui/StatusBadge.jsx';
import { taxLabelOf } from '../../lib/tax.js';

// One order: header, items, totals, delivery info. Shared by customers and admins.
// shopper: { phone, onChanged } lets the shopper send a new prescription after a rejection; staff views leave it out (read only).
export default function OrderCard({ order, shopper }) {
  return (
    <article className="card ocard">
      <header className="row between" style={{ alignItems: 'start' }}>
        <div>
          <strong>{order.order_number}</strong>
          <p className="muted">
            {formatDate(order.created_at)} · {PAYMENT_LABELS[order.payment_method]}
          </p>
        </div>
        <StatusBadge status={order.status} pickup={order.fulfilment?.method === 'pickup'} />
      </header>
      <ul className="osum-lines">
        {(order.items || []).map((item) => (
          <li key={item.id}>
            <span className="grow">
              {item.name}
              <br />
              <span className="muted">
                {variantText(item)} × {item.qty}
              </span>
            </span>
            <span>
              {item.original_price > item.price && (
                <s className="price-old">{formatPrice(item.original_price * item.qty)} </s>
              )}
              {formatPrice(item.price * item.qty)}
            </span>
          </li>
        ))}
      </ul>
      {order.discount > 0 && (
        <div className="row between" style={{ color: '#1d6b3a' }}>
          <span>
            {order.coupon_code ? `Code ${order.coupon_code}` : 'Offer'}
            {(() => {
              try {
                return JSON.parse(order.discount_note || '[]')
                  .map((item) => ` · ${item.name}`)
                  .join('');
              } catch {
                return '';
              }
            })()}
          </span>
          <strong>− {formatPrice(order.discount)}</strong>
        </div>
      )}
      {Number(order.tax) > 0 && (
        <div className="row between">
          <span className="muted">
            {taxLabelOf(order)}
            {Number(order.tax_included) ? ' included' : ''}
          </span>
          <span>{formatPrice(order.tax)}</span>
        </div>
      )}
      <div className="row between">
        <span className="muted">
          {order.fulfilment?.method === 'pickup' ? 'Pickup' : 'Delivery'}{' '}
          {formatPrice(order.shipping)}
        </span>
        <strong>Total {formatPrice(order.total)}</strong>
      </div>
      {order.rx && (
        <RxStatus
          order={order}
          readOnly={!shopper}
          phone={shopper?.phone}
          onChanged={shopper?.onChanged}
        />
      )}
      {shopper &&
        order.payment_method === 'bank_transfer' &&
        order.status !== 'cancelled' &&
        order.payment?.status !== 'paid' && <BankDetails order={order} />}
      {shopper && order.payment_method === 'bank_transfer' && order.status !== 'cancelled' && (
        <PaymentProof
          order={order}
          phone={shopper.phone || order.phone}
          onChanged={shopper.onChanged}
        />
      )}
      {shopper && order.payment_method === 'jazzcash' && (
        <OnlinePay
          order={order}
          phone={shopper.phone || order.phone}
          onChanged={shopper.onChanged}
        />
      )}
      {shopper &&
        (() => {
          const status = (order.shipments || []).find(
            (shipment) => shipment.status !== 'cancelled' && shipment.rto_state !== 'received',
          );
          return status ? (
            <div className="otrack" data-testid="shopper-parcel">
              <div>
                <span className="muted">Parcel</span> <strong>{SHIP_LABEL[status.status]}</strong>
                {status.status === 'delivery_failed' && (
                  <span className="muted">
                    . The courier could not reach you. Please keep your phone on.
                  </span>
                )}
                {status.rto_state !== 'none' && (
                  <span className="muted">
                    . It is being sent back to us. Please contact us if this is a mistake.
                  </span>
                )}
              </div>
            </div>
          ) : null;
        })()}
      {order.tracking && (order.tracking.tracking_number || order.tracking.tracking_url) && (
        <div className="otrack">
          <div>
            <span className="muted">Shipped with</span>{' '}
            <strong>{order.tracking.carrier || 'courier'}</strong>
          </div>
          {order.tracking.tracking_number && (
            <div>
              <span className="muted">Tracking no.</span>{' '}
              <strong className="otrack-no">{order.tracking.tracking_number}</strong>
            </div>
          )}
          {order.tracking.tracking_url && (
            <a
              className="btn btn-ghost btn-sm"
              href={order.tracking.tracking_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Track your parcel
            </a>
          )}
        </div>
      )}
      {(order.returns || []).map((currentReturn) => (
        <div key={currentReturn.id} className="otrack">
          <div className="row between" style={{ width: '100%' }}>
            <strong>{RETURN_STATUS[currentReturn.status]?.[0]}</strong>
            <span className={`badge badge-${RETURN_STATUS[currentReturn.status]?.[1]}`}>
              {currentReturn.status === 'rejected' ? 'refused' : currentReturn.status}
            </span>
          </div>
          <div className="muted">
            {currentReturn.items.map((item) => `${item.qty} × ${item.name}`).join(', ')} ·{' '}
            {currentReturn.reason}
          </div>
          {currentReturn.media?.length > 0 && (
            <div className="rmedia">
              {currentReturn.media.map((item) => (
                <a
                  key={item.url}
                  className="rmedia-item"
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={item.kind === 'video' ? 'Open video' : 'Open photo'}
                >
                  {item.kind === 'video' ? (
                    <video src={item.url} muted preload="metadata" />
                  ) : (
                    <img src={item.url} alt="Return attachment" />
                  )}
                  {item.kind === 'video' && <span className="rmedia-badge">Video</span>}
                </a>
              ))}
            </div>
          )}
          {currentReturn.status === 'received' && (
            <div>
              Refund: <strong>{formatPrice(currentReturn.refund)}</strong>
            </div>
          )}
          {currentReturn.seller_note && (
            <div className="muted">Store: {currentReturn.seller_note}</div>
          )}
        </div>
      ))}
      {order.slot && (
        <p className="slot-line" data-testid="order-slot">
          {order.fulfilment?.method === 'pickup' ? 'Pickup time' : 'Delivery time'}:{' '}
          {slotText(order.slot)}
        </p>
      )}
      {order.fulfilment ? (
        <p className="muted">
          {order.customer_name} · {order.phone}
          <br />
          {order.fulfilment.method === 'pickup' ? (
            <>
              Pick up at <strong>{order.fulfilment.branch_name}</strong>
              {order.fulfilment.branch_address ? `, ${order.fulfilment.branch_address}` : ''}
              {order.fulfilment.branch_phone ? ` · ${order.fulfilment.branch_phone}` : ''}
            </>
          ) : (
            <>
              {order.address}, {order.city}
              <br />
              Sent from <strong>{order.fulfilment.branch_name}</strong>
              {order.fulfilment.branch_phone ? ` · ${order.fulfilment.branch_phone}` : ''}
            </>
          )}
        </p>
      ) : (
        <p className="muted">
          {order.customer_name} · {order.phone}
          <br />
          {order.address}, {order.city}
        </p>
      )}
    </article>
  );
}
