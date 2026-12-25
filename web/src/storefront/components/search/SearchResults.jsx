import { Link } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { useInfiniteList } from '../../../shared/hooks/useInfiniteList.js';
import { formatPrice } from '../../../shared/lib/format.js';
import Highlight from '../../../shared/components/ui/Highlight.jsx';
import InfiniteSentinel from '../../../shared/components/ui/InfiniteSentinel.jsx';

// Results fill the search page and keep loading as you scroll.
export default function SearchResults({ q: query, onOpen }) {
  const term = useDebounce(query.trim(), 250);
  const list = useInfiniteList(
    (page) =>
      term.length < 2
        ? Promise.resolve({ items: [], total: 0 })
        : catalogApi.products({ q: term, page, limit: 12 }),
    [term],
  );
  if (term.length < 2) return null;
  if (list.loading && !list.first)
    return (
      <p className="muted" style={{ padding: 12 }}>
        Searching…
      </p>
    );
  if (!list.items.length)
    return (
      <p className="muted" style={{ padding: 12 }}>
        No matches for “{term}”.
      </p>
    );
  return (
    <div>
      <p className="muted" style={{ marginBottom: 6 }}>
        {list.total} result{list.total === 1 ? '' : 's'} ·{' '}
        <Link className="link" to={`/shop?q=${encodeURIComponent(term)}`}>
          Refine with filters
        </Link>
      </p>
      <div className="search-results">
        {list.items.map((item) => (
          <Link key={item.id} to={`/product/${item.slug}`} className="search-hit" onClick={onOpen}>
            {item.images[0] ? (
              <img src={item.images[0]} alt="" />
            ) : (
              <span className="img-fallback" />
            )}
            <span className="grow">
              <strong>
                <Highlight text={item.name} q={term} />
              </strong>
              <br />
              <span className="muted">{item.category_name}</span>
            </span>
            <span>
              {item.price_max > item.price ? 'From ' : ''}
              {formatPrice(item.price)}
            </span>
          </Link>
        ))}
      </div>
      <Link
        className="btn btn-ghost btn-block"
        style={{ marginTop: 12 }}
        to={`/shop?q=${encodeURIComponent(term)}`}
      >
        See all {list.total} results with filters
      </Link>
      <InfiniteSentinel more={list.more} loading={list.loading} onMore={list.loadMore} />
    </div>
  );
}
