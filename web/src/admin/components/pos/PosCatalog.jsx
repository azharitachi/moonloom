// The left side of the till: search or scan, and the grid of things to sell.
import Icon from '../../../shared/components/ui/Icon.jsx';
import { formatPrice } from '../../../shared/lib/format.js';

export default function PosCatalog({
  cat,
  cats,
  focusSearch,
  hasMore,
  inCart,
  loadMore,
  loadingMore,
  more,
  notFound,
  onEnter,
  products,
  q: query,
  setCat,
  setNotFound,
  setQ,
  tap,
}) {
  return (
    <section className="pos-left">
      <div className="pos-search">
        <Icon name="search" />
        <input
          value={query}
          onChange={(event) => {
            setQ(event.target.value);
            setNotFound('');
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onEnter();
            }
          }}
          placeholder="Scan a barcode or type a name   ( / )"
          aria-label="Scan a barcode or search"
          data-testid="pos-search"
          autoComplete="off"
          inputMode="search"
          autoFocus
        />
        {query && (
          <button
            type="button"
            className="x"
            aria-label="Clear"
            onClick={() => {
              setQ('');
              setNotFound('');
              focusSearch();
            }}
          >
            <Icon name="close" style={{ width: 16, height: 16 }} />
          </button>
        )}
      </div>
      {notFound && (
        <div className="pos-alert" role="alert">
          <Icon name="search" style={{ width: 20, height: 20 }} />
          <span data-testid="not-found">
            Not found: “{notFound}”. Check the code, or search by name.
          </span>
        </div>
      )}
      {cats.length > 1 && (
        <div className="pos-cats">
          <button type="button" aria-pressed={!cat} onClick={() => setCat('')}>
            All
          </button>
          {cats.map((currentCat) => (
            <button
              key={currentCat}
              type="button"
              aria-pressed={cat === currentCat}
              onClick={() => setCat(currentCat)}
            >
              {currentCat}
            </button>
          ))}
        </div>
      )}
      <div className="pos-grid">
        {products.map((product) => {
          const stock = product.variants.reduce((total, variant) => total + variant.stock, 0);
          const prices = product.variants.map((variant) => variant.price);
          const low = Math.min(...prices);
          const high = Math.max(...prices);
          const qtyIn = product.variants.reduce(
            (total, variant) => total + (inCart.get(variant.variant_id) || 0),
            0,
          );
          return (
            <button
              key={product.product_id}
              className="pos-tile"
              disabled={stock <= 0}
              onClick={() => tap(product)}
              data-testid="pos-item"
            >
              <div className="ph">
                {product.image ? (
                  <img src={product.image} alt="" loading="lazy" />
                ) : (
                  <span className="initial">{product.name.trim()[0]?.toUpperCase()}</span>
                )}
                {qtyIn > 0 && <span className="in-cart">{qtyIn}</span>}
                {stock <= 0 ? (
                  <span className="tag out">Out of stock</span>
                ) : stock <= 3 ? (
                  <span className="tag low">{stock} left</span>
                ) : null}
              </div>
              <div className="tx">
                <span className="nm">{product.name}</span>
                <span className="pr">
                  {low === high ? formatPrice(low) : `from ${formatPrice(low)}`}
                  {product.variants.length > 1 && <small>{product.variants.length} options</small>}
                </span>
              </div>
            </button>
          );
        })}
        {hasMore && (
          <div ref={more} className="pos-more">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={loadMore}
              disabled={loadingMore}
              data-testid="pos-more"
            >
              {loadingMore ? 'Loading…' : 'Show more items'}
            </button>
          </div>
        )}
        {!products.length && (
          <div className="pos-empty">
            {query
              ? `Nothing matches “${query}”.`
              : 'No items to sell at this branch yet. Add stock under Branches.'}
          </div>
        )}
      </div>
    </section>
  );
}
