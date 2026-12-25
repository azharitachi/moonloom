import { Link } from 'react-router-dom';
import { catalogApi } from '../../shared/api/catalogApi.js';
import { BundleCard } from '../components/product/BundleCards.jsx';
import { EmptyState, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { useNow } from '../hooks/useNow.js';
import VideoPlayer from '../components/VideoPlayer.jsx';
import { formatPrice, timeLeft } from '../../shared/lib/format.js';

export const offerText = (discount) =>
  discount.type === 'percent'
    ? `${discount.value}% off`
    : discount.type === 'amount'
      ? `${formatPrice(discount.value)} off`
      : formatPrice(discount.value);

function PromoCard({ p: product, now }) {
  const left = timeLeft(product.ends_at, now);
  const order = product.kind === 'order';
  const to = order ? '/shop' : `/shop?deal=${product.id}`;
  const text = (
    <>
      <span className="deal-off">{offerText(product)}</span>
      <strong>{product.name}</strong>
      {product.description && <span className="muted">{product.description}</span>}
      {order && product.min_order > 0 && (
        <small>On orders over {formatPrice(product.min_order)}</small>
      )}
      {left && <small className="deal-time">Ends in {left}</small>}
      <span className="deal-cta">{order ? 'Start shopping' : 'Shop this offer'} →</span>
    </>
  );
  // with a video the card is not one big link (a player inside a link cannot be used): the video, then the words and the link
  return product.video_url ? (
    <div className="deal-card deal-card--video">
      <VideoPlayer url={product.video_url} title={`${product.name} video`} />
      <Link to={to} className="deal-text">
        {text}
      </Link>
    </div>
  ) : (
    <Link to={to} className="deal-card">
      {text}
    </Link>
  );
}

export default function DealsPage() {
  const { data, loading, error } = useFetch(() => catalogApi.deals(), []);
  const now = useNow();
  if (loading)
    return (
      <div className="stack">
        <Skeleton height={120} />
        <Skeleton height={120} />
      </div>
    );
  if (error)
    return (
      <EmptyState
        icon="tag"
        title="Couldn’t load offers"
        text={error}
        to="/shop"
        action="Browse shop"
      />
    );
  const { promotions, bundles } = data;
  if (!promotions.length && !bundles.length)
    return (
      <EmptyState
        icon="tag"
        title="No offers right now"
        text="Check back soon — new offers appear here on special occasions."
        to="/shop"
        action="Browse shop"
      />
    );
  return (
    <div className="stack" style={{ gap: 24 }}>
      <header>
        <h1>Offers &amp; deals</h1>
        <p className="muted">Prices already include these offers — no code needed.</p>
      </header>
      {promotions.length > 0 && (
        <section className="deal-grid">
          {promotions.map((promotion) => (
            <PromoCard key={promotion.id} p={promotion} now={now} />
          ))}
        </section>
      )}
      {bundles.length > 0 && (
        <section className="stack" style={{ gap: 12 }}>
          <h2>Bundles</h2>
          <div className="bundle-grid">
            {bundles.map((bundle) => (
              <div key={bundle.id} className="stack" style={{ gap: 8 }}>
                <VideoPlayer url={bundle.video_url} title={`${bundle.name} video`} />
                <BundleCard bundle={bundle} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
