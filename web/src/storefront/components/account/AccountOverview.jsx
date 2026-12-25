import { Link } from 'react-router-dom';
import { ordersApi } from '../../../shared/api/ordersApi.js';
import { RxChip } from '../../../shared/components/rx/RxStatus.jsx';
import StatusBadge from '../../../shared/components/ui/StatusBadge.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import { Skeleton } from '../../../shared/components/ui/Feedback.jsx';
import StatCard from '../../../shared/components/ui/StatCard.jsx';
import HeaderActions from './HeaderActions.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';

// The account's first screen: numbers, what needs the shopper's attention, the latest order and the saved details.
//   data: the /account answer   go(tab): switch section   unread: new store replies   inbox / loyalty: the store's switches
export default function AccountOverview({ data, go, unread, inbox, loyalty }) {
  const { data: orders } = useFetch(() => ordersApi.mine(), []);
  const latest = orders?.items?.[0];
  const home = data?.addresses?.find((address) => address.is_default) || data?.addresses?.[0];
  const quick = [
    ['orders', 'Track an order', 'box'],
    inbox && ['messages', 'Write to the store', 'chat'],
    ['addresses', home ? 'Manage addresses' : 'Add an address', 'pin'],
    ['profile', 'Edit your details', 'user'],
  ].filter(Boolean);
  return (
    <div className="dash" data-testid="account-overview">
      <HeaderActions>
        <Button size="sm" to="/shop">
          <Icon name="bag" /> Continue shopping
        </Button>
      </HeaderActions>
      {unread > 0 && (
        <Callout
          tone="tip"
          icon="chat"
          title={`The store replied to ${unread} conversation${unread === 1 ? '' : 's'}`}
        >
          <button type="button" className="link link-btn" onClick={() => go('messages')}>
            Read the reply
          </button>
        </Callout>
      )}

      <div className="stats">
        <StatCard
          icon="box"
          label="Orders"
          value={data?.stats.orders ?? '–'}
          hint="All time"
          onClick={() => go('orders')}
        />
        <StatCard
          icon="cash"
          label="Spent so far"
          value={data ? formatPrice(data.stats.spent) : '–'}
          hint="Orders except cancelled"
        />
        {inbox && (
          <StatCard
            icon="chat"
            label="New replies"
            value={unread}
            tone={unread ? 'warn' : undefined}
            hint="From the store"
            onClick={() => go('messages')}
          />
        )}
        {loyalty && (
          <StatCard
            icon="tag"
            label="Points"
            value="See balance"
            hint="Earned on orders"
            onClick={() => go('points')}
          />
        )}
      </div>

      <div className="acs-grid">
        <section className="card acs-card acs-full">
          <header>
            <h2>Latest order</h2>
            {latest && (
              <button type="button" className="link-btn" onClick={() => go('orders')}>
                All orders
              </button>
            )}
          </header>
          {!orders && <Skeleton height={64} />}
          {orders && !latest && (
            <>
              <p className="muted">You have not ordered yet.</p>
              <div>
                <Button size="sm" to="/shop">
                  Start shopping
                </Button>
              </div>
            </>
          )}
          {latest && (
            <div className="acs-order">
              <div>
                <strong>{latest.order_number}</strong>
                <span className="muted">
                  {formatDate(latest.created_at)} · {(latest.items || []).length} item
                  {(latest.items || []).length === 1 ? '' : 's'} · {formatPrice(latest.total)}
                </span>
              </div>
              <div className="row" style={{ gap: 8 }}>
                {latest.rx?.status && <RxChip status={latest.rx.status} />}
                <StatusBadge
                  status={latest.status}
                  pickup={latest.fulfilment?.method === 'pickup'}
                />
                <Button variant="ghost" size="sm" onClick={() => go('orders')}>
                  View details
                </Button>
              </div>
            </div>
          )}
        </section>

        <section className="card acs-card">
          <header>
            <h2>Delivery address</h2>
            <button type="button" className="link-btn" onClick={() => go('addresses')}>
              {home ? 'Manage' : 'Add one'}
            </button>
          </header>
          {home ? (
            <p>
              <strong>{home.label}</strong>
              <br />
              {home.name} · {home.phone}
              <br />
              {home.address}, {home.city}
            </p>
          ) : (
            <p className="muted">Save an address so checkout is one tap.</p>
          )}
        </section>

        {inbox && (
          <section className="card acs-card">
            <header>
              <h2>Messages</h2>
              <button type="button" className="link-btn" onClick={() => go('messages')}>
                {unread > 0 ? 'Read replies' : 'Write to the store'}
              </button>
            </header>
            <p className="muted">
              {unread > 0
                ? `The store has replied to ${unread} conversation${unread === 1 ? '' : 's'}.`
                : 'Ask the store about an order or a product.'}
            </p>
          </section>
        )}

        <section className="card acs-card">
          <header>
            <h2>Your details</h2>
            <button type="button" className="link-btn" onClick={() => go('profile')}>
              Edit
            </button>
          </header>
          <p>
            {data?.user.name}
            <br />
            <span className="muted">{data?.user.email}</span>
            {data?.user.phone && (
              <>
                <br />
                <span className="muted">{data.user.phone}</span>
              </>
            )}
          </p>
        </section>
      </div>

      <div className="quick">
        {quick.map(([id, label, icon]) => (
          <Link
            key={id}
            to={`/shopper?tab=${id}`}
            className="quick-item"
            onClick={(event) => {
              event.preventDefault();
              go(id);
            }}
          >
            <Icon name={icon} />
            <span>{label}</span>
            <Icon name="right" />
          </Link>
        ))}
      </div>
    </div>
  );
}
