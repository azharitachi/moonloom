import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import FormSection, { MoreDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
import { ErrorMessage, Skeleton } from '../../shared/components/ui/Feedback.jsx';
import StatusBadge from '../../shared/components/ui/StatusBadge.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { formatDate, formatPrice, PAYMENT_LABELS } from '../../shared/lib/format.js';

const CONTACT = { whatsapp: 'WhatsApp', sms: 'SMS', email: 'Email' };
function Stat({ label, value }) {
  return (
    <div className="cust-stat">
      <span className="muted">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function Yes({ on, yes = 'Yes', no = 'No' }) {
  return <Badge tone={on ? 'ok' : 'neutral'}>{on ? yes : no}</Badge>;
}

function Favourites({ title, rows, map = (item) => item }) {
  return (
    <div>
      <h3 className="muted" style={{ marginBottom: 6 }}>
        {title}
      </h3>
      {rows.length ? (
        <ul className="fav-list">
          {rows.map((row) => (
            <li key={row.label}>
              <span>{map(row.label)}</span>
              <strong>{row.qty}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Not enough orders yet</p>
      )}
    </div>
  );
}

function AdminCustomerDetail() {
  const { id } = useParams();
  const { data, loading, error } = useFetch(() => adminApi.customer(id), [id]);
  if (loading)
    return (
      <div className="stack">
        <Skeleton height={48} />
        <Skeleton height={140} />
        <Skeleton height={200} />
      </div>
    );
  if (error) return <ErrorMessage message={error} />;
  const { user, stats, prefs, addresses, orders, coupons, favourites: fav, wishlist } = data;
  const orderCols = [
    { key: 'order_number', label: 'Order', primary: true },
    { key: 'created_at', label: 'Placed', render: (object) => formatDate(object.created_at) },
    {
      key: 'total',
      label: 'Total',
      align: 'right',
      render: (object) =>
        formatPrice(object.total) +
        (object.discount > 0 ? ` (saved ${formatPrice(object.discount)})` : ''),
    },
    { key: 'status', label: 'Status', render: (object) => <StatusBadge status={object.status} /> },
  ];
  return (
    <>
      <PageHeader
        title={user.name}
        subtitle={`${user.email}${user.phone ? ` · ${user.phone}` : ''} · joined ${formatDate(user.created_at)}`}
      >
        <Link className="btn btn-ghost btn-sm" to="/admin/customers">
          ← All customers
        </Link>
      </PageHeader>
      <div className="stack" style={{ gap: 16 }}>
        <div className="cust-stats">
          <Stat label="Orders" value={stats.orders} />
          <Stat label="Total spent" value={formatPrice(stats.spent)} />
          <Stat label="Average order" value={formatPrice(stats.average)} />
          <Stat label="Saved with offers" value={formatPrice(stats.saved_with_codes)} />
          <Stat
            label="Last order"
            value={stats.last_order_at ? formatDate(stats.last_order_at) : '—'}
          />
        </div>

        <MoreDetails hint="Account details for this customer." />
        <FormSection
          optional
          title="Preferences"
          summary={CONTACT[prefs.contact] ? `Contact by ${CONTACT[prefs.contact]}` : 'Not set'}
          description="What this customer chose in their account."
        >
          <dl className="kv">
            <dt>Contact by</dt>
            <dd>{CONTACT[prefs.contact] || 'Not set'}</dd>
            <dt>Offers &amp; new arrivals emails</dt>
            <dd>
              <Yes on={!!prefs.notify_offers} yes="Opted in" no="Opted out" />
            </dd>
            <dt>Order updates</dt>
            <dd>
              <Yes on={prefs.notify_orders !== false} yes="On" no="Off" />
            </dd>
            <dt>Usual size</dt>
            <dd>{prefs.size || 'Not set'}</dd>
            <dt>Favourite colour</dt>
            <dd>{prefs.color || 'Not set'}</dd>
            <dt>Preferred payment</dt>
            <dd>{PAYMENT_LABELS[prefs.payment] || 'Not set'}</dd>
            <dt>Browsing view</dt>
            <dd>{prefs.default_view || 'Store default'}</dd>
          </dl>
        </FormSection>

        <FormSection
          optional
          title="Shopping behaviour"
          summary="Favourite categories, brands and more"
          description="Worked out from their orders (cancelled ones excluded). Numbers are items bought."
        >
          <div className="cust-grid">
            <Favourites title="Categories" rows={fav.categories} />
            <Favourites title="Sizes" rows={fav.sizes} />
            <Favourites title="Colours" rows={fav.colors} />
            <Favourites
              title="Payment (orders)"
              rows={fav.payments}
              map={(line) => PAYMENT_LABELS[line] || line}
            />
            <Favourites title="Codes used" rows={coupons} />
          </div>
        </FormSection>

        <FormSection
          optional
          title={`Saved items (${wishlist.length})`}
          summary={wishlist.length ? `${wishlist.length} saved` : 'None'}
          description="Products they hearted. Good ideas for a targeted offer."
        >
          {wishlist.length ? (
            <ul className="ie-list">
              {wishlist.map((item) => (
                <li key={item.id}>
                  {item.image ? <img src={item.image} alt="" /> : <span className="pp-ph" />}
                  <div className="ie-main">
                    <Link to={`/admin/products/${item.id}`}>{item.name}</Link>
                  </div>
                  <strong>{formatPrice(item.price)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Nothing saved.</p>
          )}
        </FormSection>

        <FormSection
          optional
          title={`Addresses (${addresses.length})`}
          summary={addresses.length ? `${addresses.length} saved` : 'None'}
        >
          {addresses.length ? (
            <ul className="fav-list">
              {addresses.map((address) => (
                <li key={address.id}>
                  <span>
                    {address.label ? <strong>{address.label}: </strong> : null}
                    {address.address}, {address.city}
                  </span>
                  {address.is_default ? <Badge tone="info">Default</Badge> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No saved addresses.</p>
          )}
        </FormSection>

        <FormSection
          title="Orders"
          description={
            stats.orders > orders.length ? `Latest ${orders.length} of ${stats.orders}.` : undefined
          }
        >
          <DataTable columns={orderCols} rows={orders} empty="No orders yet." />
        </FormSection>
      </div>
    </>
  );
}

export default withDetails(AdminCustomerDetail);
