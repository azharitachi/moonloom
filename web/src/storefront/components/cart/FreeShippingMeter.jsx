import { useSettings } from '../../../shared/hooks/useSettings.js';
import { formatPrice } from '../../../shared/lib/format.js';

// "Add Rs. X more for free delivery" progress bar — nudges bigger baskets.
export default function FreeShippingMeter({ subtotal }) {
  const { freeShippingOver } = useSettings();
  if (!freeShippingOver) return null;
  const left = freeShippingOver - subtotal;
  return (
    <div className="card meter">
      <p>
        {left > 0 ? (
          <>
            Add <strong>{formatPrice(left)}</strong> more for free delivery
          </>
        ) : (
          <strong>🎉 You get free delivery!</strong>
        )}
      </p>
      <div className="progress">
        <span style={{ width: `${Math.min(100, (subtotal / freeShippingOver) * 100)}%` }} />
      </div>
    </div>
  );
}
