import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Button from '../../../shared/components/ui/Button.jsx';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import Price from '../../../shared/components/ui/Price.jsx';
import VideoPlayer from '../VideoPlayer.jsx';

const external = (link) => /^https?:/.test(link);
const cta = (item, variant) =>
  item?.label &&
  (external(item.link) ? (
    <a key={item.label} className={`btn btn-${variant}`} href={item.link}>
      {item.label}
    </a>
  ) : (
    <Button key={item.label} to={item.link} variant={variant}>
      {item.label}
    </Button>
  ));

// layout: classic (full gradient/photo banner) | split (text + image side by side)
//         tiles (compact banner) | grid (slim intro strip) | sidebar (slim, the categories sit beside it)
//         focus (words beside one product, hero.product) | lookbook (tall picture with the words over it)
export default function HeroBanner({ hero: override, layout: layoutOverride, mark: markOverride }) {
  const site = useSite();
  const hero = override || site.hero;
  const layout = layoutOverride || site.layout;
  const mark = markOverride || site.brand.mark;
  const slides = [hero, ...(hero.slides || [])];
  const [index, setIndex] = useState(0);
  const many = hero.enabled && slides.length > 1;
  const idx = index < slides.length ? index : 0;
  useEffect(() => {
    if (!many || !hero.autoplay) return undefined;
    const currentSetInterval = setInterval(
      () => setIndex((previous) => (previous + 1) % slides.length),
      5500,
    );
    return () => clearInterval(currentSetInterval);
  }, [many, hero.autoplay, slides.length]);
  if (!hero.enabled) return null;
  return (
    <div className="hero-wrap">
      <Slide hero={slides[idx]} layout={layout} mark={mark} />
      {many && (
        <div className="hero-dots" role="tablist" aria-label="Slides">
          {slides.map((_, position) => (
            <button
              key={position}
              type="button"
              role="tab"
              aria-selected={position === idx}
              aria-label={`Slide ${position + 1}`}
              className={position === idx ? 'on' : ''}
              onClick={() => setIndex(position)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const HERO_SHAPE = { tiles: 'compact', grid: 'strip', sidebar: 'strip', lookbook: 'lookbook' };

// A silent video behind the words is not shown to people who asked their device for less motion; they get the photo or colour instead.
const motionAllowed = () => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function Slide({ hero, layout, mark }) {
  const motion = motionAllowed();
  const video = motion && hero.video_url ? hero.video_url : '';
  const text = (
    <>
      {hero.kicker && <p className="hero-kicker">{hero.kicker}</p>}
      {hero.title && <h1>{hero.title}</h1>}
      {hero.text && <p className="hero-text">{hero.text}</p>}
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {cta(hero.primary_cta, 'accent')}
        {cta(hero.secondary_cta, 'ghost')}
      </div>
    </>
  );

  if (layout === 'focus' && hero.product) return <FocusSlide hero={hero} text={text} mark={mark} />;
  if (layout === 'split' || layout === 'focus') {
    return (
      <section className="hero hero--split">
        <div className="hero-body">{text}</div>
        <div
          className="hero-media"
          style={hero.image_url ? { backgroundImage: `url(${hero.image_url})` } : undefined}
        >
          {video && <VideoPlayer url={video} background poster={hero.image_url} />}
          {!hero.image_url && !video && <span>{mark}</span>}
        </div>
      </section>
    );
  }
  const style =
    hero.image_url && layout !== 'grid' && layout !== 'sidebar'
      ? {
          backgroundImage: `linear-gradient(90deg, rgba(0,0,0,0.65), rgba(0,0,0,0.15)), url(${hero.image_url})`,
        }
      : undefined;
  return (
    <section
      className={`hero hero--${HERO_SHAPE[layout] || 'classic'}${video ? ' hero--video' : ''}`}
      style={style}
    >
      {video && layout !== 'grid' && layout !== 'sidebar' && (
        <VideoPlayer url={video} background poster={hero.image_url} />
      )}
      {text}
    </section>
  );
}

// "Focus" home style: the words on one side, one product (hero.product is its slug) on the other.
function FocusSlide({ hero, text, mark }) {
  const { data } = useFetch(
    () => catalogApi.product(hero.product).catch(() => null),
    [hero.product],
  );
  const product = data?.product;
  const picture = product?.images?.[0] || hero.image_url;
  return (
    <section className="hero hero--split hero--focus">
      <div className="hero-body">{text}</div>
      <Link
        className="hero-media hero-product"
        to={product ? `/product/${product.slug}` : '/shop'}
        style={picture ? { backgroundImage: `url(${picture})` } : undefined}
      >
        {!picture && <span>{mark}</span>}
        {product && (
          <span className="hero-product-tag">
            <strong>{product.name}</strong>
            <Price price={product.price} compareAt={product.compare_at_price} />
          </span>
        )}
      </Link>
    </section>
  );
}
