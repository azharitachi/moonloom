import { Link } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { useSite } from '../../../shared/hooks/useSettings.js';

// Category shortcuts. Round story-style scroller by default; image tiles in the "tiles" layout.
export default function CategoryCircles() {
  const { data } = useFetch(() => catalogApi.categories(), []);
  const { layout } = useSite();
  const items = data?.items || [];
  if (!items.length) return null;

  if (layout === 'tiles' || layout === 'lookbook') {
    return (
      <nav
        className={`tiles${layout === 'lookbook' ? ' tiles--editorial' : ''}`}
        aria-label="Categories"
      >
        {items.map((item) => (
          <Link key={item.id} to={`/shop?category=${item.slug}`} className="tile">
            {item.image_url ? (
              <img src={item.image_url} alt="" loading="lazy" />
            ) : (
              <span className="tile-initial">{item.name[0]}</span>
            )}
            <span className="tile-name">{item.name}</span>
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav className="circles scroll-row" aria-label="Categories">
      {items.map((item) => (
        <Link key={item.id} to={`/shop?category=${item.slug}`} className="circle">
          <span className="circle-img">
            {item.image_url ? <img src={item.image_url} alt="" loading="lazy" /> : item.name[0]}
          </span>
          <span>{item.name}</span>
        </Link>
      ))}
    </nav>
  );
}
