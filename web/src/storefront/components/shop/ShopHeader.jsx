import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { useSite } from '../../../shared/hooks/useSettings.js';

// Title + result count on top of /shop. (Searching happens in the navbar search box only.)
export default function ShopHeader({ params, apply, total, ready }) {
  const { listing } = useSite();
  const { data } = useFetch(() => catalogApi.categories(), []);
  const query = params.get('q') || '';
  const cats = (params.get('category') || '').split(',').filter(Boolean);
  const category = cats.length === 1 ? data?.items.find((item) => item.slug === cats[0]) : null;
  const title = query
    ? `Results for “${query}”`
    : params.get('deal')
      ? 'Special offer'
      : params.get('sale') === '1'
        ? 'Sale'
        : category
          ? category.name
          : 'Shop';

  const clear = () => {
    const currentParams = new URLSearchParams(params);
    currentParams.delete('q');
    currentParams.delete('page');
    apply(currentParams);
  };
  return (
    <header className={`shop-head shop-head--${listing.header}`}>
      <div className="shop-head-text">
        <h1>{title}</h1>
        {ready && (
          <p className="shop-count">
            {total} product{total === 1 ? '' : 's'}
            {query ? ' found' : ''}
          </p>
        )}
      </div>
      {query && (
        <button type="button" className="btn btn-ghost btn-sm shop-clear-btn" onClick={clear}>
          Clear search
        </button>
      )}
    </header>
  );
}
