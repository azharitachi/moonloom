import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { formatDay, formatUntil } from '../../shared/lib/subscriptionStore.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import { SupportContact } from './SubscriptionEnded.jsx';

// Loads the subscription once, refreshes every 10 minutes. null = no limit on this store (or not loaded yet).
export function useSubscription() {
  const [sub, setSub] = useState(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      adminApi
        .subscription()
        .then((result) => live && setSub(result.subscription?.managed ? result.subscription : null))
        .catch(() => {});
    load();
    const currentSetInterval = setInterval(load, 10 * 60 * 1000);
    return () => {
      live = false;
      clearInterval(currentSetInterval);
    };
  }, []);
  return sub;
}

const toneOf = (days) => (days <= 3 ? 'danger' : days <= 14 ? 'warn' : 'ok');
const daysText = (daysLeft) => (daysLeft <= 1 ? 'Ends today' : `${daysLeft} days left`);

// Always visible in the top bar.
export function SubscriptionPill({ sub }) {
  if (!sub) return null;
  return (
    <span
      className={`sub-pill sub-${toneOf(sub.daysLeft)}`}
      title={`Subscription valid until ${formatUntil(sub.expiresAt)}`}
    >
      <Icon name="clock" />
      <span className="sub-pill-full hide-mobile">
        Valid until {formatDay(sub.expiresAt)} · {daysText(sub.daysLeft)}
      </span>
      <span className="hide-desktop">
        Until{' '}
        {new Date(sub.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
      </span>
    </span>
  );
}

// Sidebar card: the exact end time, plus the support contact once renewal is close.
export function SubscriptionCard({ sub }) {
  if (!sub) return null;
  const soon = sub.daysLeft <= 14;
  return (
    <div className={`sub-card sub-${toneOf(sub.daysLeft)}`}>
      <span className="sub-card-title">
        <Icon name="clock" /> Subscription{sub.plan ? ` · ${sub.plan}` : ''}
      </span>
      <b>Valid until {formatUntil(sub.expiresAt)}</b>
      <small>{daysText(sub.daysLeft)}</small>
      {soon && (
        <details className="sub-renew">
          <summary>Renew with support</summary>
          <SupportContact support={sub.support} />
        </details>
      )}
    </div>
  );
}

// A strip above the page when renewal is near.
export function SubscriptionBanner({ sub }) {
  if (!sub || sub.daysLeft > 14) return null;
  return (
    <div className={`sub-banner sub-${toneOf(sub.daysLeft)}`} role="status">
      <Icon name="clock" />
      <div>
        <b>
          Your subscription {sub.daysLeft <= 1 ? 'ends today' : `ends in ${sub.daysLeft} days`} (
          {formatUntil(sub.expiresAt)}).
        </b>
        <span>
          {' '}
          After that, the admin and the shop stop working until it is renewed. Contact support to
          renew:
        </span>
        <SupportContact support={sub.support} />
      </div>
    </div>
  );
}
