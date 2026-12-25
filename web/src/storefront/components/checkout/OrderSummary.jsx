import { useCartView } from '../../hooks/useCartView.js';
import CouponBox from '../cart/CouponBox.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import CartTotals from '../cart/CartTotals.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { variantText } from '../../../shared/lib/options.js';

// Collapsed by default on phones so the form stays above the fold.
export default function OrderSummary() {
  const currentUseCartView = useCartView();
  const { items, count } = currentUseCartView;
  return (
    <details className="card osum">
      <summary>
        <span>
          Order summary · {count} item{count === 1 ? '' : 's'}
        </span>
        <span className="row">
          <strong>{formatPrice(currentUseCartView.total)}</strong>
          <Icon name="down" />
        </span>
      </summary>
      <ul className="osum-lines">
        {items.map((item) => (
          <li key={item.variantId}>
            {item.image ? <img src={item.image} alt="" /> : <span className="img-fallback" />}
            <span className="grow">
              {item.name}
              <br />
              <span className="muted">
                {variantText(item)} × {item.qty}
              </span>
            </span>
            <span>
              {currentUseCartView.originalOf(item) > currentUseCartView.priceOf(item) && (
                <s className="price-old">
                  {formatPrice(currentUseCartView.originalOf(item) * item.qty)}{' '}
                </s>
              )}
              {formatPrice(currentUseCartView.priceOf(item) * item.qty)}
            </span>
          </li>
        ))}
      </ul>
      <CouponBox />
      <CartTotals />
    </details>
  );
}
