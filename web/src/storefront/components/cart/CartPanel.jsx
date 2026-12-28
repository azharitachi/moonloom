import { Link } from 'react-router-dom';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import { useCartView } from '../../hooks/useCartView.js';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import { formatPrice } from '../../../shared/lib/format.js';
import { variantText } from '../../../shared/lib/options.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import QuantityInput from '../../../shared/components/ui/QuantityInput.jsx';
import CartTotals from './CartTotals.jsx';
import CouponBox from './CouponBox.jsx';
import FreeShippingMeter from './FreeShippingMeter.jsx';
import { useWide } from '../../hooks/useWide.js';

// One compact cart line for the side panel.
function PanelLine({ item }) {
  const currentUseCartView = useCartView();
  const site = useSite();
  const menu = !!useSettings().restaurant;
  const price = currentUseCartView.priceOf(item);
  const was = currentUseCartView.originalOf(item);
  const promo = currentUseCartView.promoOf(item);
  const problem = currentUseCartView.problemOf(item);
  return (
    <article className="cd-line">
      <Link to={`/product/${item.slug}`}>
        {item.image ? (
          <img src={item.image} alt="" />
        ) : (
          <span className="img-fallback">{site.brand.mark}</span>
        )}
      </Link>
      <div>
        <div className="row between" style={{ alignItems: 'start' }}>
          <Link to={`/product/${item.slug}`}>
            <strong>{item.name}</strong>
          </Link>
          <button
            className="icon-btn"
            onClick={() => currentUseCartView.remove(item.variantId)}
            aria-label={`Remove ${item.name}`}
          >
            <Icon name="trash" />
          </button>
        </div>
        <p className="muted">{variantText(item)}</p>
        {promo && <span className="tag-inline cline-promo">{promo.name}</span>}
        {problem && (
          <p className="cline-problem" role="alert">
            {problem.reason === 'gone' && 'No longer available.'}
            {problem.reason === 'soon' && 'Not on sale yet.'}
            {problem.reason === 'quote' && 'Has no price: please contact the store.'}
            {problem.reason === 'low' &&
              (problem.stock === 0 ? (
                menu ? (
                  'Not available right now.'
                ) : (
                  'Sold out.'
                )
              ) : (
                <>
                  Only {problem.stock} left.{' '}
                  <button
                    type="button"
                    className="link"
                    onClick={() => currentUseCartView.setQty(item.variantId, problem.stock)}
                  >
                    Change to {problem.stock}
                  </button>
                </>
              ))}
          </p>
        )}
        <div className="row between" style={{ marginTop: 6 }}>
          <QuantityInput
            value={item.qty}
            max={item.stock}
            onChange={(value) => currentUseCartView.setQty(item.variantId, value)}
          />
          <span className="cline-price">
            {was > price && <s className="price-old">{formatPrice(was * item.qty)}</s>}
            <strong>{formatPrice(price * item.qty)}</strong>
          </span>
        </div>
      </div>
    </article>
  );
}

// The scrolling part of the panel: free-delivery meter, the items and the coupon box.
export function CartPanelBody() {
  const { items, subtotal, discount } = useCartView();
  const { closeCart } = useCartDrawer();
  const wide = useWide();
  const leave = () => !wide && closeCart(); // the over-the-page panel gets out of the way; the docked one stays
  if (!items.length)
    return (
      <div className="cd-empty">
        <p>Your cart is empty.</p>
        <Button to="/shop" onClick={leave}>
          Start shopping
        </Button>
      </div>
    );
  return (
    <>
      <FreeShippingMeter subtotal={subtotal - discount} />
      <div className="cd-lines">
        {items.map((item) => (
          <PanelLine key={item.variantId} item={item} />
        ))}
      </div>
      <CouponBox />
      <div className="cd-breakdown">
        <CartTotals part="breakdown" />
      </div>
    </>
  );
}

// The part that never scrolls away: totals and the Checkout button, pinned to the bottom of the panel.
export function CartPanelFoot() {
  const { items, blocked } = useCartView();
  const { closeCart } = useCartDrawer();
  const wide = useWide();
  if (!items.length) return null;
  return (
    <div className="cd-foot">
      <CartTotals part="total" />
      {blocked ? (
        <Button block disabled>
          Fix the items marked above
        </Button>
      ) : (
        <Button to="/checkout" block onClick={() => !wide && closeCart()}>
          Checkout
        </Button>
      )}
    </div>
  );
}
