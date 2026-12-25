import Icon from '../../shared/components/ui/Icon.jsx';
import { formatUntil } from '../../shared/lib/subscriptionStore.js';

export function SupportContact({ support = {} }) {
  const wa = (support.whatsapp || '').replace(/\D/g, '');
  const rows = [
    support.email && ['mail', 'Email', support.email, `mailto:${support.email}`],
    support.phone && [
      'phone',
      'Call',
      support.phone,
      `tel:${support.phone.replace(/[^\d+]/g, '')}`,
    ],
    wa && ['chat', 'WhatsApp', `+${wa}`, `https://wa.me/${wa}`],
  ].filter(Boolean);
  if (!rows.length && !support.hours)
    return <p className="sub-none">Please contact the company that provides your store.</p>;
  return (
    <ul className="sub-contact">
      {support.name && (
        <li>
          <b>{support.name}</b>
        </li>
      )}
      {rows.map(([icon, label, text, href]) => (
        <li key={label}>
          <Icon name={icon} />
          <span>{label}</span>
          <a
            href={href}
            {...(href.startsWith('http') ? { target: '_blank', rel: 'noreferrer' } : {})}
          >
            {text}
          </a>
        </li>
      ))}
      {support.hours && (
        <li className="sub-hours">
          <Icon name="clock" />
          <span>Hours</span>
          <b>{support.hours}</b>
        </li>
      )}
    </ul>
  );
}

// Shown on the admin login page after the subscription ended.
export default function SubscriptionEnded({ info, onRetry }) {
  return (
    <div className="card sub-ended" role="alert">
      <span className="sub-ended-icon">
        <Icon name="clock" />
      </span>
      <h2>Your subscription has ended</h2>
      {info?.expiresAt && (
        <p>
          It was valid until <b>{formatUntil(info.expiresAt)}</b>. Admin access is paused until it
          is renewed. Your products, orders and customers are safe.
        </p>
      )}
      <h3>Contact support to renew</h3>
      <SupportContact support={info?.support} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
        I have renewed, try signing in again
      </button>
    </div>
  );
}
