import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { catalogApi } from '../../shared/api/catalogApi.js';
import ProductGrid, { ProductGridSkeleton } from '../components/product/ProductGrid.jsx';
import ActiveFilters from '../components/shop/ActiveFilters.jsx';
import CategoryChips from '../components/shop/CategoryChips.jsx';
import NoResults from '../components/shop/NoResults.jsx';
import ShopHeader from '../components/shop/ShopHeader.jsx';
import FilterBar from '../components/shop/FilterBar.jsx';
import FilterPanel from '../components/shop/FilterPanel.jsx';
import FilterTopBar from '../components/shop/FilterTopBar.jsx';
import FilterSheet from '../components/shop/FilterSheet.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import { EmptyState, ErrorMessage } from '../../shared/components/ui/Feedback.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import { useListView } from '../hooks/useListView.js';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';
import { useSite } from '../../shared/hooks/useSettings.js';
import { activeCount, clearAll } from '../lib/filterParams.js';

export default function ShopPage() {
  const [params, setParams] = useSearchParams();
  const [sheetOpen, setSheetOpen] = useState(false);
  const view = useListView();
  const top = useSite().filter_ui.position === 'top';
  const value = params.get('q');
  const sort = params.get('sort') || 'recommended';

  const list = useInfiniteList(
    (page) => catalogApi.products({ ...Object.fromEntries(params), page, limit: 12 }),
    [params.toString()],
  );
  const { items, total, loading, error } = list;
  const ready = !!list.first;
  // While a new list is loading the filters stay as they were (they used to vanish and come back, which dropped the
  // keyboard focus and made a handle being used disappear under the pointer).
  const lastFacets = useRef([]);
  if (list.first) lastFacets.current = list.first.facets || [];
  const facets = lastFacets.current;

  const apply = (next) => setParams(next, { replace: true });
  const count = activeCount(params);

  return (
    <div>
      <ShopHeader params={params} apply={apply} total={total} ready={ready} />
      <CategoryChips params={params} apply={apply} />
      <div className="avail-switch">
        <Segmented
          variant="tabs"
          value={params.get('availability') || ''}
          onChange={(other) => {
            const next = new URLSearchParams(params);
            if (other) next.set('availability', other);
            else next.delete('availability');
            next.delete('page');
            apply(next);
          }}
          options={[
            { value: '', label: 'All' },
            { value: 'available', label: 'Available now' },
            { value: 'upcoming', label: 'Coming soon' },
          ]}
        />
      </div>
      <FilterBar
        total={total}
        activeCount={count}
        sort={sort}
        onSort={(other) => {
          const next = new URLSearchParams(params);
          next.set('sort', other);
          next.delete('page');
          apply(next);
        }}
        onOpenFilters={() => setSheetOpen(true)}
        view={view}
      />

      {top && (ready || facets.length > 0) && (
        <FilterTopBar facets={facets} params={params} apply={apply} count={count} />
      )}
      <div className={`shop-layout${top ? ' shop-top' : ''}`}>
        {!top && (
          <aside className="shop-side hide-mobile">
            <div className="shop-side-head">
              <h3>
                <Icon name="sliders" /> Filters
                {count > 0 && <span className="fsec-count">{count}</span>}
              </h3>
              {count > 0 && (
                <button className="link-btn" onClick={() => apply(clearAll(params))}>
                  Clear all
                </button>
              )}
            </div>
            <FilterPanel facets={facets} params={params} apply={apply} />
          </aside>
        )}

        <section className="shop-main">
          <ActiveFilters facets={facets} params={params} apply={apply} />
          <ErrorMessage message={error} />
          {loading && !ready && <ProductGridSkeleton style={view.style} />}
          {ready && !items.length && <NoResults params={params} apply={apply} style={view.style} />}
          {items.length > 0 && (
            <ProductGrid products={items} style={view.style} highlight={value} />
          )}
          {ready && items.length > 0 && (
            <InfiniteSentinel
              more={list.more}
              loading={loading}
              onMore={list.loadMore}
              endText={`You've seen all ${total} products`}
            />
          )}
          {!ready && !loading && !error && <EmptyState title="Nothing here" />}
        </section>
      </div>

      <FilterSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        params={params}
        facets={facets}
        onApply={apply}
      />
    </div>
  );
}
