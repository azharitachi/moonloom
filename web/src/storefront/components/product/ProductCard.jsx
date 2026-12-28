import { Link } from 'react-router-dom';
import { swatchOf } from '../../../shared/lib/swatch.js';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import { discountPercent } from '../../../shared/lib/format.js';
import { comingLabel } from '../../../shared/lib/launch.js';
import Highlight from '../../../shared/components/ui/Highlight.jsx';
import Stars from './Stars.jsx';
import HeartButton from './HeartButton.jsx';
import Price from '../../../shared/components/ui/Price.jsx';

export default function ProductCard({ product, highlight }) {
  const { cards, brand } = useSite();
  const { restaurant } = useSettings();
  const off = discountPercent(product.price, product.compare_at_price);
  const soon = !!product.upcoming;
  const soldOut = !soon && !product.price_on_request && product.total_stock <= 0;
  const [first, second] = product.images;
  const colors = (product.colors || [])
    .map((color) => ({ ...color, swatch: swatchOf(color.name, color.swatch) }))
    .filter((color) => color.swatch); // a colour with no known shade shows no dot
  return (
    <Link to={`/product/${product.slug}`} className="pcard">
      <div className="pcard-img">
        {first ? (
          <img src={first} alt={product.name} loading="lazy" />
        ) : (
          <span className="img-fallback">{brand.mark}</span>
        )}
        {second && cards.hover_swap && <img className="alt" src={second} alt="" loading="lazy" />}
        {!soon && off > 0 && <span className="tag tag-sale">-{off}%</span>}
        {product.deal?.badge && <span className="tag tag-deal">{product.deal.badge}</span>}
        <HeartButton productId={product.id} className="heart-card" />
        {soon && <span className="tag-soon">{comingLabel(product)}</span>}
        {soldOut && (
          <span className="tag-soldout">{restaurant ? 'Not available now' : 'Sold out'}</span>
        )}
      </div>
      <div className="pcard-body">
        <h3>
          <Highlight text={product.name} q={highlight} />
        </h3>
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
        {product.review_count > 0 && (
          <span className="pcard-rating">
            <Stars value={product.rating} />
            <span className="muted">({product.review_count})</span>
          </span>
        )}
        {cards.show_swatches && colors.length > 1 && (
          <div className="pcard-colors" aria-label={`${colors.length} colors`}>
            {colors.slice(0, 4).map((color) => (
              <span
                key={color.name}
                className="dot"
                title={color.name}
                style={{ background: color.swatch }}
              />
            ))}
            {colors.length > 4 && <span className="muted">+{colors.length - 4}</span>}
          </div>
        )}
      </div>
    </Link>
  );
}
