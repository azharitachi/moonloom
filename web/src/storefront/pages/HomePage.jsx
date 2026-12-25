import { Link } from 'react-router-dom';
import { catalogApi } from '../../shared/api/catalogApi.js';
import { useFetch } from '../../shared/hooks/useFetch.js';
import DealsStrip from '../components/home/DealsStrip.jsx';
import HeroBanner from '../components/home/HeroBanner.jsx';
import HomeSection from '../components/home/HomeSection.jsx';
import { useSite } from '../../shared/hooks/useSettings.js';

// The order and content of the home page are configured by the admin (Admin → Appearance).
// The "sidebar" style puts the category list beside everything on a wide screen (phones keep the round shortcuts).
export default function HomePage() {
  const site = useSite();
  const content = (
    <div className="stack" style={{ gap: 28 }}>
      <HeroBanner />
      <DealsStrip />
      {site.sections.map((section) => (
        <HomeSection key={section.id} section={section} />
      ))}
    </div>
  );
  if (site.layout !== 'sidebar') return content;
  return (
    <div className="home-sidebar">
      <CategoryList />
      {content}
    </div>
  );
}

function CategoryList() {
  const { data } = useFetch(() => catalogApi.categories(), []);
  const items = data?.items || [];
  if (!items.length) return null;
  return (
    <nav className="cat-side hide-mobile" aria-label="Categories">
      <h2>Categories</h2>
      {items.map((item) => (
        <Link key={item.id} to={`/shop?category=${item.slug}`}>
          {item.name}
        </Link>
      ))}
      <Link to="/shop" className="cat-side-all">
        All products
      </Link>
    </nav>
  );
}
