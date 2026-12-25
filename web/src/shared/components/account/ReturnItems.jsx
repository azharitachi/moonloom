import Select from '../ui/Select.jsx';
import { leftToReturn } from '../../lib/returns.js';
import { formatPrice } from '../../lib/format.js';
import { variantText } from '../../lib/options.js';

// Tick the items that come back and say how many. value: { [lineId]: qty }.
export default function ReturnItems({ order, value, onChange }) {
  return (
    <div className="rtn-lines">
      {order.items.map((item) => {
        const left = leftToReturn(order, item);
        if (left <= 0) return null;
        const qty = value[item.id] || 0;
        return (
          <div key={item.id} className="rtn-line">
            <label>
              <input
                type="checkbox"
                checked={qty > 0}
                onChange={(event) =>
                  onChange({ ...value, [item.id]: event.target.checked ? left : 0 })
                }
              />
              <span>
                {item.name}
                <br />
                <span className="muted">
                  {variantText(item)} · {formatPrice(item.price)} each
                </span>
              </span>
            </label>
            {left > 1 && qty > 0 && (
              <Select
                compact
                label={`How many of ${item.name}`}
                value={qty}
                onChange={(other) => onChange({ ...value, [item.id]: other })}
                options={Array.from({ length: left }, (_, index) => ({
                  value: index + 1,
                  label: String(index + 1),
                }))}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export const pickedItems = (value) =>
  Object.entries(value)
    .filter(([, other]) => other > 0)
    .map(([id, qty]) => ({ id, qty }));
export const pickedWorth = (order, value) =>
  order.items.reduce((total, item) => total + (value[item.id] || 0) * item.price, 0);
