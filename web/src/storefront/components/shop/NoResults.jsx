import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { clearAll } from '../../lib/filterParams.js';
import ProductGrid from '../product/ProductGrid.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Chip from '../../../shared/components/ui/Chip.jsx';

// Helpful dead end: what to change, where to go, and products worth a look.
export default function NoResults({ params, apply, style }) {
  const value = params.get('q');
  const { data: cats } = useFetch(() => catalogApi.categories(), []);
  const { data: picks } = useFetch(
    () => catalogApi.products({ sort: 'recommended', limit: 4 }),
    [],
  );
  const hasFilters = [...params.keys()].some((item) => item !== 'q' && item !== 'sort');
  return (
    <div className="noresults">
      <h2>{value ? `No matches for “${value}”` : 'No products match'}</h2>
      <ul className="muted noresults-tips">
        {value && <li>Check the spelling or try a shorter, more general word.</li>}
        {hasFilters && <li>Remove a filter or two to widen the results.</li>}
      </ul>
      <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        {hasFilters && <Button onClick={() => apply(clearAll(params))}>Clear filters</Button>}
        {value && (
          <Button
            variant="ghost"
            onClick={() => {
              const currentParams = new URLSearchParams(params);
              currentParams.delete('q');
              apply(currentParams);
            }}
          >
            Clear search
          </Button>
        )}
      </div>
      {cats?.items.length > 0 && (
        <div>
          <p className="muted" style={{ marginBottom: 8 }}>
            Browse a category
          </p>
          <div className="chip-row" style={{ justifyContent: 'center' }}>
            {cats.items.slice(0, 8).map((item) => (
              <Chip
                key={item.id}
                onClick={() => apply(new URLSearchParams({ category: item.slug }))}
              >
                {item.name}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {picks?.items.length > 0 && (
        <div className="noresults-picks">
          <h3>You might like</h3>
          <ProductGrid products={picks.items} style={style === 'list' ? 'grid' : style} />
        </div>
      )}
    </div>
  );
}
