import BannerGrid from './BannerGrid.jsx';
import CategoryCircles from './CategoryCircles.jsx';
import PerkStrip from './PerkStrip.jsx';
import ProductRail from './ProductRail.jsx';

// source → /products query (+ "see all" link)
function railQuery(source) {
  if (source === 'sale') return [{ sale: 1, limit: 8 }, '/shop?sale=1'];
  if (source === 'recommended') return [{ sort: 'recommended', limit: 8 }, '/shop'];
  if (source === 'top_rated') return [{ sort: 'top_rated', limit: 8 }, '/shop?sort=top_rated'];
  if (source?.startsWith('category:')) {
    const text = source.slice(9);
    return [{ category: text, limit: 8 }, `/shop?category=${text}`];
  }
  return [{ sort: 'newest', limit: 8 }, '/shop?sort=newest'];
}

function TextBlock({ section }) {
  if (!section.body && !section.title) return null;
  return (
    <section className="text-block">
      {section.title && <h2>{section.title}</h2>}
      {section.body && <p>{section.body}</p>}
    </section>
  );
}

export default function HomeSection({ section }) {
  if (!section.enabled) return null;
  if (section.type === 'categories') return <CategoryCircles />;
  if (section.type === 'banners') return <BannerGrid items={section.items} title={section.title} />;
  if (section.type === 'text') return <TextBlock section={section} />;
  if (section.type === 'perks') return <PerkStrip />;
  const [query, seeAll] = railQuery(section.source);
  return <ProductRail title={section.title || 'Products'} query={query} seeAll={seeAll} />;
}
