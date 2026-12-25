// Choose a size, colour or other option before adding an item to the cart.
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import { optText } from './posHelpers.js';

export default function PosVariantPick({ add, focusSearch, pick, setPick }) {
  return (
    <Sheet open={!!pick} onClose={() => setPick(null)} variant="drawer" title={pick?.name || ''}>
      <div className="var-list">
        {pick?.variants.map((variant) => (
          <button
            key={variant.variant_id}
            disabled={variant.stock <= 0}
            onClick={() => {
              add(variant);
              setPick(null);
              focusSearch();
            }}
            data-testid="pick-variant"
          >
            <span>
              {optText(variant) || 'Standard'}
              <small>{variant.stock > 0 ? `${variant.stock} here` : 'Out of stock here'}</small>
            </span>
            <strong>{formatPrice(variant.price)}</strong>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
