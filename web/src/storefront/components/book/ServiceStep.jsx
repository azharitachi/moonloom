import Icon from '../../../shared/components/ui/Icon.jsx';
import { formatPrice } from '../../../shared/lib/format.js';
import { hoursText } from '../../../shared/lib/appointments.js';

// Step 1: what do you want done? Grouped by category, each with how long it takes and what it costs.
export default function ServiceStep({ services, onPick }) {
  const groups = new Map();
  for (const item of services) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="step-service">
      {[...groups.entries()].map(([category, items]) => (
        <section key={category}>
          <h2 className="bk-group">{category}</h2>
          <div className="bk-list">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="bk-service"
                onClick={() => onPick(item)}
                data-testid={`service-${item.name}`}
              >
                {item.image ? (
                  <img src={item.image} alt="" />
                ) : (
                  <span className="bk-ph" aria-hidden="true" />
                )}
                <span className="bk-main">
                  <strong>{item.name}</strong>
                  <small>{hoursText(item.duration)}</small>
                </span>
                <span className="bk-price">
                  {item.toPrice > item.fromPrice ? 'From ' : ''}
                  {formatPrice(item.fromPrice)}
                </span>
                <Icon name="right" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
