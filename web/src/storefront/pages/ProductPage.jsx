import { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { catalogApi } from '../../shared/api/catalogApi.js';
import AlsoViewed from '../components/product/AlsoViewed.jsx';
import Similar from '../components/product/Similar.jsx';
import Gallery from '../components/product/Gallery.jsx';
import Reviews from '../components/product/Reviews.jsx';
import ProductInfo from '../components/product/ProductInfo.jsx';
import VideoPlayer from '../components/VideoPlayer.jsx';
import { EmptyState, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';

export default function ProductPage() {
  const { slug } = useParams();
  const { data, loading, error } = useFetch(() => catalogApi.product(slug), [slug]);
  // the rating shown under the title follows the reviews section (a new review changes it without reloading the page)
  const [live, setLive] = useState(null);
  const onSummary = useCallback((found) => setLive({ slug, found }), [slug]);

  if (loading)
    return (
      <div className="product-page">
        <Skeleton height={0} style={{ aspectRatio: '4 / 5', height: 'auto' }} />
        <Skeleton height={200} />
      </div>
    );
  if (error)
    return (
      <EmptyState
        icon="search"
        title="Product not found"
        text={error}
        to="/shop"
        action="Back to shop"
      />
    );
  const { product } = data;
  const summary = live?.slug === product.slug ? live.found : product.reviews;
  // what search engines read: the name, photos, description and star rating
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    image: product.images,
    description: product.description || undefined,
    ...(summary.count
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: summary.average,
            reviewCount: summary.count,
          },
        }
      : {}),
  };
  return (
    <div>
      <p className="muted crumbs">
        <Link to="/shop">Shop</Link> /{' '}
        <Link to={`/shop?category=${product.category_slug}`}>{product.category_name}</Link> /{' '}
        {product.name}
      </p>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }}
      />
      <div className="product-page">
        <Gallery images={product.images} name={product.name} />
        <ProductInfo key={product.id} product={product} summary={summary} />
      </div>
      {product.video_url && (
        <section className="product-video" aria-label="Product video">
          <h2>Watch</h2>
          <VideoPlayer
            url={product.video_url}
            poster={product.images[0]}
            title={`${product.name} video`}
          />
        </section>
      )}
      {!product.upcoming && (
        <Reviews
          key={`r-${product.slug}`}
          slug={product.slug}
          summary={summary}
          onSummary={onSummary}
        />
      )}
      <Similar key={`s-${product.slug}`} slug={product.slug} />
      <AlsoViewed key={product.slug} slug={product.slug} />
    </div>
  );
}
