import { useCartView } from '../../hooks/useCartView.js';
import { useFulfilment } from '../../lib/fulfilmentStore.js';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import { formatPrice } from '../../../shared/lib/format.js';
import { taxName } from '../../../shared/lib/tax.js';

// Subtotal, each promotion that applied, delivery and the total. Reads the live (server-priced) cart.
// part: 'all' (default), 'breakdown' (everything but the total) or 'total' (just the total and savings).
export default function CartTotals({ part = 'all' }) {
  const currentUseCartView = useCartView();
  const currentUseFulfilment = useFulfilment();
  const { branches, tax } = useSettings();
  const showLines = part !== 'total';
  const showTotal = part !== 'breakdown';
  return (
    <dl className={`totals${part === 'total' ? ' totals-compact' : ''}`}>
      {showLines && (
        <>
          <div>
            <dt>Subtotal</dt>
            <dd>{formatPrice(currentUseCartView.subtotal)}</dd>
          </div>
          {currentUseCartView.applied.map((item) => (
            <div key={item.id} className="totals-save">
              <dt>
                {item.name}
                {item.sets > 1 ? ` × ${item.sets}` : ''}
              </dt>
              <dd>− {formatPrice(item.amount)}</dd>
            </div>
          ))}
          <div>
            <dt>{branches && currentUseFulfilment.method === 'pickup' ? 'Pickup' : 'Delivery'}</dt>
            <dd>
              {currentUseCartView.shipping === 0
                ? 'Free'
                : formatPrice(currentUseCartView.shipping)}
            </dd>
          </div>
          {tax && (
            <div className="totals-tax">
              <dt>
                {taxName(tax)} ({tax.rate}%){currentUseCartView.taxIncluded ? ' included' : ''}
              </dt>
              <dd>{formatPrice(currentUseCartView.tax)}</dd>
            </div>
          )}
        </>
      )}
      {showTotal && (
        <>
          <div className="grand">
            <dt>Total</dt>
            <dd>{formatPrice(currentUseCartView.total)}</dd>
          </div>
          {currentUseCartView.savings > 0 && (
            <p className="totals-saved">
              🎉 You’re saving {formatPrice(currentUseCartView.savings)} on this order
            </p>
          )}
        </>
      )}
    </dl>
  );
}
