import { timeLeft, formatPrice } from '../../../shared/lib/format.js';
import { useNow } from '../../hooks/useNow.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// "Eid Sale — ends in 2d 4h". `save` is shown when a variant is chosen.
export default function DealBanner({ deal, save }) {
  const now = useNow();
  if (!deal) return null;
  const left = timeLeft(deal.ends_at, now);
  return (
    <div className="deal-banner" role="note">
      <Icon name="tag" />
      <div>
        <strong>{deal.name}</strong>
        {deal.description && <span className="muted"> · {deal.description}</span>}
        <div className="deal-meta">
          {save > 0 && <span>You save {formatPrice(save)}</span>}
          {left && <span>Ends in {left}</span>}
        </div>
      </div>
    </div>
  );
}
