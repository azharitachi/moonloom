// The right side of the till: the cart, the discount, the total and the pay button.
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

export default function PosCart({
  canPay,
  cart,
  confirm,
  count,
  coupon,
  customer,
  discount,
  focusSearch,
  holdNow,
  needsPin,
  quote,
  quoteError,
  reset,
  rx,
  rxNeeded,
  setCartOpen,
  setDiscountOpen,
  setExtras,
  setPay,
  setPayError,
  setQty,
  setRxOpen,
  total,
}) {
  return (
    <section className="pos-right" aria-label="Cart">
      <div className="pos-cart-head">
        <span>
          Current sale
          {count > 0 && (
            <small>
              {count} item{count === 1 ? '' : 's'}
            </small>
          )}
        </span>
        <button
          className="tb close btn btn-ghost btn-sm"
          onClick={() => {
            setCartOpen(false);
            focusSearch();
          }}
        >
          Add more
        </button>
      </div>
      <button
        type="button"
        className="pos-cust"
        onClick={() => setExtras(true)}
        data-testid="pos-cust"
      >
        <span className="av">
          {(customer.name || customer.phone || '+').trim()[0]?.toUpperCase()}
        </span>
        <span className="who">
          <b>{customer.name || customer.phone || 'Add customer'}</b>
          <small>
            {customer.name && customer.phone
              ? customer.phone
              : coupon
                ? `Code ${coupon.toUpperCase()}`
                : 'Name, phone, coupon and points'}
          </small>
        </span>
        <Icon name="chevron" className="go" style={{ width: 18, height: 18 }} />
      </button>
      <div className="pos-cart" data-testid="pos-cart">
        {!cart.length && (
          <div className="pos-cart-empty">
            <Icon name="bag" />
            Nothing in the cart yet.
            <br />
            Scan an item or tap one.
          </div>
        )}
        {cart.map((item) => (
          <div key={item.variantId} className="pos-line" data-testid="cart-line">
            <div className="th">
              {item.image ? <img src={item.image} alt="" /> : item.name.trim()[0]?.toUpperCase()}
            </div>
            <div>
              <div className="nm">{item.name}</div>
              <div className="sub">
                {item.option ? `${item.option} · ` : ''}
                {formatPrice(item.price)}
              </div>
            </div>
            <div className="rt">
              <span className="lt">{formatPrice(item.price * item.qty)}</span>
              <span className="pos-qty">
                <button
                  aria-label={item.qty === 1 ? 'Remove' : 'Fewer'}
                  className={item.qty === 1 ? 'rm' : ''}
                  onClick={() => setQty(item.variantId, item.qty - 1)}
                >
                  {item.qty === 1 ? '✕' : '−'}
                </button>
                <span className="q" data-testid="line-qty">
                  {item.qty}
                </span>
                <button aria-label="More" onClick={() => setQty(item.variantId, item.qty + 1)}>
                  +
                </button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="pos-foot">
        <ErrorMessage message={quoteError} />
        {rxNeeded && (
          <button
            type="button"
            className={`pos-rxbar${rx ? ' on' : ''}`}
            onClick={() => setRxOpen(true)}
            data-testid="pos-rx-open"
          >
            <Icon name="tag" style={{ width: 20, height: 20 }} />
            {rx ? (
              <span>
                <b>{rx.patient_name}</b> · Dr {rx.doctor_name}
                <small>
                  {rx.status === 'approved'
                    ? 'Approved prescription'
                    : 'New photo: manager PIN needed at payment'}{' '}
                  · tap to change
                </small>
              </span>
            ) : (
              <span>
                <b>Prescription needed</b>
                <small>
                  {(quote?.rx_products || []).join(', ') || 'This sale has prescription-only items'}{' '}
                  · tap to add
                </small>
              </span>
            )}
          </button>
        )}
        {needsPin && (
          <div className="pos-alert">
            <Icon name="lock" style={{ width: 20, height: 20 }} />
            <span>{quote.error}</span>
          </div>
        )}
        <div className="pos-tools">
          <button
            className={Number(discount.value) > 0 ? 'on' : ''}
            onClick={() => setDiscountOpen(true)}
            data-testid="open-discount"
          >
            <Icon name="percent" />
            {Number(discount.value) > 0
              ? `Discount ${discount.value}${discount.type === 'percent' ? '%' : ''}`
              : 'Discount'}
          </button>
          <button
            className={customer.phone || customer.name || coupon ? 'on' : ''}
            onClick={() => setExtras(true)}
            data-testid="open-extras"
          >
            <Icon name="user" />
            Customer
          </button>
          <button disabled={!cart.length} onClick={holdNow} data-testid="hold-cart">
            <Icon name="clock" />
            Hold
          </button>
          <button
            disabled={!cart.length}
            onClick={async () => {
              if (
                await confirm({
                  title: 'Clear the cart?',
                  text: 'All items in the cart will be removed.',
                  confirmLabel: 'Clear cart',
                  danger: true,
                })
              ) {
                reset();
                focusSearch();
              }
            }}
          >
            <Icon name="trash" />
            Clear
          </button>
        </div>
        <div className="pos-sum">
          {quote?.ok && (
            <>
              <div>
                <span>Subtotal</span>
                <span>{formatPrice(quote.subtotal)}</span>
              </div>
              {quote.applied.map((item, index) => (
                <div key={index} className="disc">
                  <span>{item.name}</span>
                  <span>−{formatPrice(item.amount)}</span>
                </div>
              ))}
              {quote.manual_discount > 0 && (
                <div className="disc">
                  <span>
                    Discount
                    {discount.type === 'percent' && discount.value ? ` (${discount.value}%)` : ''}
                  </span>
                  <span>−{formatPrice(quote.manual_discount)}</span>
                </div>
              )}
              {quote.loyalty?.discount > 0 && (
                <div className="disc" data-testid="cart-points">
                  <span>Points ({quote.loyalty.used})</span>
                  <span>−{formatPrice(quote.loyalty.discount)}</span>
                </div>
              )}
              {quote.loyalty && quote.loyalty.earn > 0 && (
                <div data-testid="cart-earn">
                  <span>Customer earns</span>
                  <span>{quote.loyalty.earn} points</span>
                </div>
              )}
              {quote.tax > 0 && (
                <div data-testid="cart-tax">
                  <span>
                    {quote.tax_info?.label || 'Sales tax'} ({quote.tax_info?.rate}%)
                    {quote.tax_included ? ' included' : ''}
                  </span>
                  <span>{formatPrice(quote.tax)}</span>
                </div>
              )}
              {quote.fee > 0 && (
                <div data-testid="cart-fee">
                  <span>FBR POS fee</span>
                  <span>{formatPrice(quote.fee)}</span>
                </div>
              )}
            </>
          )}
          <div className="grand" style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Total</span>
            <span data-testid="cart-total">{formatPrice(total)}</span>
          </div>
        </div>
        <button
          className="pos-paybtn"
          disabled={!canPay}
          onClick={() => {
            setPayError('');
            setPay(true);
          }}
          data-testid="pos-pay"
        >
          <Icon name="cash" style={{ width: 24, height: 24 }} />
          {total > 0 ? `Pay ${formatPrice(total)}` : 'Pay'}
          <small>F8</small>
        </button>
      </div>
    </section>
  );
}
