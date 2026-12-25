import { accountApi } from '../../api/accountApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';
import { worth } from '../../lib/loyalty.js';
import { ErrorMessage, Spinner } from '../../../shared/components/ui/Feedback.jsx';

// The customer's loyalty points: what they have, what it is worth, and where it came from.
export default function PointsTab() {
  const { data, error } = useFetch(() => accountApi.loyalty(), []);
  if (error) return <ErrorMessage message={error} />;
  if (!data) return <Spinner />;
  if (!data.enabled) return <p className="muted">Loyalty points are not available right now.</p>;
  const { rules } = data;
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="points-tab">
      <section className="card stack" style={{ gap: 6 }}>
        <span className="muted">Your points</span>
        <strong style={{ fontSize: '2rem' }} data-testid="points-balance">
          {data.balance}
        </strong>
        <span className="muted">
          Worth {formatPrice(worth(rules, data.balance))} off your next order. You earn 1 point for
          every {formatPrice(rules.earn_spend)} you spend, and {rules.redeem_points} points take{' '}
          {formatPrice(rules.redeem_value)} off (use at least {rules.min_redeem} at a time).
          {rules.expire_months > 0
            ? ` Points expire after ${rules.expire_months} months without a purchase.`
            : ''}
        </span>
      </section>
      <section className="card stack" style={{ gap: 8 }}>
        <b>History</b>
        {data.history.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Points you earn will show up here.
          </p>
        ) : (
          <ul className="stack" style={{ gap: 10, listStyle: 'none', margin: 0, padding: 0 }}>
            {data.history.map((item) => (
              <li key={item.id} className="row between" style={{ gap: 10 }}>
                <span>
                  {item.label}
                  {item.order_number ? ` · ${item.order_number}` : ''}
                  <br />
                  <span className="muted">{formatDate(item.at)}</span>
                </span>
                <b>{item.points > 0 ? `+${item.points}` : item.points}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
