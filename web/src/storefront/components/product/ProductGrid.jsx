import { Skeleton } from '../../../shared/components/ui/Feedback.jsx';
import ProductCard from './ProductCard.jsx';
import ProductRow from './ProductRow.jsx';

// One list of products in any of the store's listing designs:
// grid | list | magazine | masonry | showcase | compact (see styles/listing.css)
export default function ProductGrid({ products, style = 'grid', highlight }) {
  if (style === 'list')
    return (
      <div className="plist">
        {products.map((product) => (
          <ProductRow key={product.id} product={product} highlight={highlight} />
        ))}
      </div>
    );
  return (
    <div className={`pgrid pgrid--${style}`}>
      {products.map((product) => (
        <ProductCard key={product.id} product={product} highlight={highlight} />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 6, style = 'grid' }) {
  if (style === 'list') {
    return (
      <div className="plist">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} height={140} />
        ))}
      </div>
    );
  }
  return (
    <div className={`pgrid pgrid--${style}`}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index}>
          <Skeleton height={0} style={{ aspectRatio: '4 / 5', height: 'auto' }} />
          <Skeleton height={16} width="70%" style={{ marginTop: 10 }} />
        </div>
      ))}
    </div>
  );
}
