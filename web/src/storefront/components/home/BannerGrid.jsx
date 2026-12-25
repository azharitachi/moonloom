import { Link } from 'react-router-dom';

const external = (link) => /^(https?:|tel:|mailto:)/.test(link);

// Up to three promo tiles side by side (stacked on phones). Whole tile is a link.
export default function BannerGrid({ items = [], title }) {
  const shown = items.filter((item) => item.title || item.image_url);
  if (!shown.length) return null;
  return (
    <section>
      {title && <h2 className="section-title">{title}</h2>}
      <div className={`banners banners-${shown.length}`}>
        {shown.map((item, index) => {
          const inner = (
            <div className="banner-copy">
              {item.title && <h3>{item.title}</h3>}
              {item.text && <p>{item.text}</p>}
              {item.cta && <span className="banner-cta">{item.cta} →</span>}
            </div>
          );
          const style = item.image_url
            ? {
                backgroundImage: `linear-gradient(0deg, rgba(0,0,0,.55), rgba(0,0,0,.05)), url(${item.image_url})`,
              }
            : undefined;
          const cls = `banner${item.image_url ? ' has-img' : ''}`;
          return item.link && external(item.link) ? (
            <a key={index} className={cls} style={style} href={item.link}>
              {inner}
            </a>
          ) : (
            <Link key={index} className={cls} style={style} to={item.link || '/shop'}>
              {inner}
            </Link>
          );
        })}
      </div>
    </section>
  );
}
