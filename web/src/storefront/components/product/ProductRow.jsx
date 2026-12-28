import { Link } from 'react-router-dom';
import { swatchOf } from '../../../shared/lib/swatch.js';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import { discountPercent, formatPrice } from '../../../shared/lib/format.js';
import { comingLabel } from '../../../shared/lib/launch.js';
import Highlight from '../../../shared/components/ui/Highlight.jsx';
import Stars from './Stars.jsx';
import Price from '../../../shared/components/ui/Price.jsx';

// "List" design: photo on the left, details on the right. Good for products people compare.
export default function ProductRow({ product, highlight }) {
  const { brand, cards } = useSite();
  const { restaurant } = useSettings();
  const off = discountPercent(product.price, product.compare_at_price);
  const soon = !!product.upcoming;
  const soldOut = !soon && !product.price_on_request && product.total_stock <= 0;
  const colors = (product.colors || [])
    .map((color) => ({ ...color, swatch: swatchOf(color.name, color.swatch) }))
    .filter((color) => color.swatch); // a colour with no known shade shows no dot
  return (
    <Link to={`/product/${product.slug}`} className="prow">
      <div className="prow-img">
        {product.images[0] ? (
          <img src={product.images[0]} alt={product.name} loading="lazy" />
        ) : (
          <span className="img-fallback">{brand.mark}</span>
        )}
        {!soon && off > 0 && <span className="tag tag-sale">-{off}%</span>}
        {soon && <span className="tag-soon">{comingLabel(product)}</span>}
        {soldOut && (
          <span className="tag-soldout">{restaurant ? 'Not available now' : 'Sold out'}</span>
        )}
      </div>
      <div className="prow-body">
        <span className="prow-cat">{product.category_name}</span>
        <h3>
          <Highlight text={product.name} q={highlight} />
        </h3>
        {product.review_count > 0 && (
          <span className="pcard-rating">
            <Stars value={product.rating} />
            <span className="muted">({product.review_count})</span>
          </span>
        )}
        {product.description && <p className="prow-desc">{product.description}</p>}
        {product.sizes?.length > 0 && (
          <div className="prow-sizes">
            {product.sizes.map((size) => (
              <span key={size}>{size}</span>
            ))}
          </div>
        )}
        {cards.show_swatches && colors.length > 1 && (
          <div className="pcard-colors">
            {colors.slice(0, 6).map((color) => (
              <span
                key={color.name}
                className="dot"
                title={color.name}
                style={{ background: color.swatch }}
              />
            ))}
          </div>
        )}
        <div className="prow-foot">
          {product.price_tba ? (
            <span className="price-tba">Price to be announced</span>
          ) : product.price_on_request ? (
            <span className="price-tba" data-testid="price-ask">
              Contact for price
            </span>
          ) : (
            <Price
              price={product.price}
              compareAt={product.compare_at_price}
              from={product.price_max > product.price}
            />
          )}
          {!soon && off > 0 && (
            <span className="prow-save">
              Save {formatPrice(product.compare_at_price - product.price)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
