import { formatPrice } from '../../lib/format.js';

// from: show "From Rs. X" (the product has variants at different prices)
export default function Price({ price, compareAt, from }) {
  return (
    <span className="price">
      {from && <span className="price-from">From</span>}
      <strong>{formatPrice(price)}</strong>
      {compareAt > price && <s className="price-old">{formatPrice(compareAt)}</s>}
    </span>
  );
}
