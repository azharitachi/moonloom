import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSite } from '../../../shared/hooks/useSettings.js';
import { addRecent, clearRecent, getRecent } from '../../lib/recentSearches.js';
import SearchBar from './SearchBar.jsx';

// The one search box of the site (navbar, desktop). Shows recent searches on focus and
// mirrors the current ?q= when you are on the shop page.
export default function HeaderSearch() {
  const { wording } = useSite();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const urlQ = pathname === '/shop' ? new URLSearchParams(search).get('q') || '' : '';
  const [query, setQuery] = useState(urlQ);
  const [focus, setFocus] = useState(false);
  const [recent, setRecent] = useState(getRecent());
  useEffect(() => setQuery(urlQ), [urlQ]);

  const go = (term) => {
    setFocus(false);
    if (!term) {
      if (urlQ) navigate('/shop');
      return;
    }
    addRecent(term);
    setRecent(getRecent());
    navigate(`/shop?q=${encodeURIComponent(term)}`);
  };
  return (
    <div
      className="hsearch hide-mobile"
      onFocus={() => {
        setRecent(getRecent());
        setFocus(true);
      }}
      onBlur={() => setTimeout(() => setFocus(false), 150)}
    >
      <SearchBar
        className="topbar-search"
        value={query}
        onChange={setQuery}
        placeholder={wording.search_placeholder}
        onSubmit={go}
      />
      {focus && !query && recent.length > 0 && (
        <div className="recent-pop">
          <div className="row between">
            <strong>Recent searches</strong>
            <button
              type="button"
              className="link-btn"
              onMouseDown={(event) => event.preventDefault()}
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
              <button
                key={item}
                type="button"
                className="chip"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setQuery(item);
                  go(item);
                }}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
