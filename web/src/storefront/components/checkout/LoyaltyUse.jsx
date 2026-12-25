import { useEffect, useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import { earnFor, maxUsable, usable } from '../../lib/loyalty.js';
import { formatPrice } from '../../../shared/lib/format.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';

// Checkout: how many points the customer has and how many they want to use. `base` = what the goods cost after promotions.
export function useLoyaltyBalance(user, rules) {
  const [balance, setBalance] = useState(null);
  useEffect(() => {
    if (!user || !rules) {
      setBalance(null);
      return;
    }
    accountApi
      .loyalty()
      .then((result) => setBalance(result.enabled ? result.balance : null))
      .catch(() => setBalance(null));
  }, [user?.id, !!rules]); // eslint-disable-line react-hooks/exhaustive-deps
  return balance;
}

export default function LoyaltyUse({ rules, user, balance, base, typed, onTyped, creating }) {
  if (!rules) return null;
  const guest = !user;
  const use = usable(rules, balance || 0, base, typed);
  const earn = earnFor(rules, base - use.discount);
  const max = maxUsable(rules, balance || 0, base);
  return (
    <section className="card stack" style={{ gap: 8 }} data-testid="loyalty-use">
      <b>Loyalty points</b>
      {guest ? (
        <p className="muted" style={{ margin: 0 }}>
          {creating
            ? `You will earn ${earn} points on this order.`
            : 'Log in, or create an account below, to earn points on this order.'}
        </p>
      ) : balance === null ? (
        <p className="muted" style={{ margin: 0 }}>
          Loading your points…
        </p>
      ) : (
        <>
          <p style={{ margin: 0 }}>
            You have <b data-testid="loyalty-balance">{balance}</b> points.{' '}
            {max > 0
              ? `Use up to ${max} on this order.`
              : balance > 0
                ? `Use at least ${rules.min_redeem} points at a time.`
                : 'You will earn points with this order.'}
          </p>
          {max > 0 && (
            <div className="row" style={{ gap: 8, alignItems: 'end' }}>
              <Field
                label="Points to use"
                type="number"
                min="0"
                inputMode="numeric"
                value={typed}
                onChange={(event) => onTyped(event.target.value)}
                data-testid="loyalty-points"
              />
              <Button
                type="button"
                variant="ghost"
                onClick={() => onTyped(String(max))}
                data-testid="loyalty-max"
              >
                Use {max}
              </Button>
            </div>
          )}
          <ErrorMessage message={use.error} />
          {use.discount > 0 && (
            <p className="success-box" style={{ margin: 0 }} data-testid="loyalty-off">
              {use.points} points take {formatPrice(use.discount)} off.
            </p>
          )}
          {earn > 0 && (
            <p className="muted" style={{ margin: 0 }}>
              You will earn {earn} points on this order.
            </p>
          )}
        </>
      )}
    </section>
  );
}
