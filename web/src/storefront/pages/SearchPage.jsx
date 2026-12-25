import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { catalogApi } from '../../shared/api/catalogApi.js';
import ProductGrid from '../components/product/ProductGrid.jsx';
import SearchBar from '../components/search/SearchBar.jsx';
import SearchResults from '../components/search/SearchResults.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { useSite } from '../../shared/hooks/useSettings.js';
import { addRecent, clearRecent, getRecent } from '../lib/recentSearches.js';

// A normal page (not a popup): search box on top, live results below.
// When empty: recent searches, categories and popular products.
export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(getRecent());
  const navigate = useNavigate();
  const { nav, wording, listing } = useSite();
  const { data } = useFetch(() => catalogApi.categories(), []);
  const { data: picks } = useFetch(
    () => catalogApi.products({ sort: 'recommended', limit: 4 }),
    [],
  );
  const go = (term) => {
    if (!term) return;
    addRecent(term);
    navigate(`/shop?q=${encodeURIComponent(term)}`);
  };

  return (
    <div className="stack narrow-wide" style={{ gap: 18 }}>
      <h1>Search</h1>
      <SearchBar
        value={query}
        onChange={setQuery}
        onSubmit={go}
        placeholder={wording.search_placeholder}
        autoFocus
      />
      {query.trim().length < 2 ? (
        <>
          {recent.length > 0 && (
            <section>
              <div className="row between" style={{ marginBottom: 10 }}>
                <h3>Recent searches</h3>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    clearRecent();
                    setRecent([]);
                  }}
                >
                  Clear
                </button>
              </div>
              <div className="chip-row">
                {recent.map((item) => (
                  <Chip key={item} onClick={() => go(item)}>
                    {item}
                  </Chip>
                ))}
              </div>
            </section>
          )}
          <section>
            <h3 style={{ marginBottom: 10 }}>Browse</h3>
            <div className="chip-row">
              {(data?.items || []).map((item) => (
                <Chip key={item.id} onClick={() => navigate(`/shop?category=${item.slug}`)}>
                  {item.name}
                </Chip>
              ))}
              {nav.show_sale && (
                <Chip onClick={() => navigate('/shop?sale=1')}>{nav.sale_label}</Chip>
              )}
            </div>
          </section>
          {picks?.items.length > 0 && (
            <section>
              <h3 style={{ marginBottom: 12 }}>Popular right now</h3>
              <ProductGrid
                products={picks.items}
                style={listing.style === 'list' ? 'grid' : listing.style}
              />
            </section>
          )}
        </>
      ) : (
        <SearchResults q={query} onOpen={() => addRecent(query.trim())} />
      )}
    </div>
  );
}
