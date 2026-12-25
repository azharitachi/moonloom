import { Link } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { useSite } from '../../../shared/hooks/useSettings.js';
import ProductGrid from '../product/ProductGrid.jsx';
import ProductCard from '../product/ProductCard.jsx';
import { Skeleton } from '../../../shared/components/ui/Feedback.jsx';

// A titled set of products. Swipeable row by default; a plain grid in the "grid" layout.
export default function ProductRail({ title, query, seeAll }) {
  const { data, loading } = useFetch(() => catalogApi.products(query), [JSON.stringify(query)]);
  return <RailView title={title} data={data} loading={loading} seeAll={seeAll} />;
}

// The same row for products that come from anywhere (data.items)
export function RailView({ title, data, loading, seeAll, testid }) {
  const site = useSite();
  const asGrid = ['grid', 'sidebar', 'lookbook'].includes(site.layout);
  const { style } = site.listing;
  if (data && !data.items.length) return null;
  return (
    <section className="rail" data-testid={testid}>
      <div className="row between rail-head">
        <h2>{title}</h2>
        {seeAll && (
          <Link to={seeAll} className="link">
            See all
          </Link>
        )}
      </div>
      {style !== 'grid' ? (
        <>
          {loading && !data && <Skeleton height={240} />}
          {data && (
            <ProductGrid products={data.items.slice(0, style === 'list' ? 4 : 8)} style={style} />
          )}
        </>
      ) : asGrid ? (
        <div className="rail-grid">
          {loading &&
            !data &&
            Array.from({ length: 4 }, (_, index) => <Skeleton key={index} height={240} />)}
          {data?.items.map((item) => (
            <ProductCard key={item.id} product={item} />
          ))}
        </div>
      ) : (
        <div className="scroll-row rail-row">
          {loading &&
            !data &&
            Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} height={240} width={170} style={{ flex: 'none' }} />
            ))}
          {data?.items.map((item) => (
            <div className="rail-item" key={item.id}>
              <ProductCard product={item} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
