import { useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import StatCard from '../../shared/components/ui/StatCard.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, Skeleton, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import StatusBadge from '../../shared/components/ui/StatusBadge.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { useSettings } from '../../shared/hooks/useSettings.js';
import SetupGuide from '../components/SetupGuide.jsx';
import { formatDate, formatPrice } from '../../shared/lib/format.js';

const COLUMNS = [
  { key: 'order_number', label: 'Order', primary: true },
  { key: 'customer_name', label: 'Customer' },
  { key: 'created_at', label: 'Date', render: (object) => formatDate(object.created_at) },
  { key: 'total', label: 'Total', align: 'right', render: (object) => formatPrice(object.total) },
  { key: 'status', label: 'Status', render: (object) => <StatusBadge status={object.status} /> },
];

const PERIODS = [
  [0, 'All time'],
  [7, 'Last 7 days'],
  [30, 'Last 30 days'],
  [90, 'Last 90 days'],
];

const QUICK = [
  ['/admin/products/new', 'Add a product', 'tag'],
  ['/admin/import', 'Import products', 'upload'],
  ['/admin/appearance', 'Change the look', 'palette'],
  ['/admin/email', 'Edit emails', 'mail'],
];

export default function AdminDashboard() {
  const [days, setDays] = useState(0);
  const taxOn = !!useSettings().tax;
  const { data, loading, error } = useFetch(() => adminApi.dashboard(days), [days]);
  if (error) return <ErrorMessage message={error} />;
  return (
    <>
      <PageHeader title="Home" subtitle="How the store is doing and what needs your attention.">
        <Button size="sm" to="/admin/products/new">
          <Icon name="plus" /> Add product
        </Button>
      </PageHeader>

      <div
        className="row"
        style={{ gap: 8, flexWrap: 'wrap', margin: '4px 0 14px' }}
        role="group"
        aria-label="Period"
      >
        {PERIODS.map(([payload, label]) => (
          <Chip key={payload} active={days === payload} onClick={() => setDays(payload)}>
            {label}
          </Chip>
        ))}
      </div>

      {loading ? (
        <div
          className="stack"
          style={{ gap: 16 }}
          role="status"
          aria-busy="true"
          data-testid="loading"
        >
          <div className="stats">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} height={92} />
            ))}
          </div>
          <Skeleton height={220} />
          <TableSkeleton rows={4} cols={3} />
        </div>
      ) : (
        <div className="dash">
          <SetupGuide setup={data.setup} />
          {(data.pending > 0 || data.lowStock > 0) && (
            <div className="dash-alerts">
              {data.pending > 0 && (
                <Callout
                  tone="warn"
                  title={`${data.pending} order${data.pending > 1 ? 's' : ''} waiting to be confirmed`}
                >
                  Customers are waiting for a reply.{' '}
                  <Link className="link" to="/admin/orders">
                    Review orders
                  </Link>
                </Callout>
              )}
              {data.lowStock > 0 && (
                <Callout
                  tone="danger"
                  title={`${data.lowStock} variant${data.lowStock > 1 ? 's are' : ' is'} almost out of stock`}
                >
                  Restock or hide them so shoppers don’t order what you can’t ship.{' '}
                  <Link className="link" to="/admin/products">
                    Open products
                  </Link>
                </Callout>
              )}
            </div>
          )}
          {(data.profit.productsMissingCost > 0 || data.profit.ordersMissingCost > 0) && (
            <Callout tone="info" title="Profit needs your purchase prices">
              {data.profit.productsMissingCost} product
              {data.profit.productsMissingCost === 1 ? ' has' : 's have'} no purchase price
              {data.profit.ordersMissingCost > 0
                ? `, so ${data.profit.ordersMissingCost} order${data.profit.ordersMissingCost === 1 ? ' is' : 's are'} left out of the profit below`
                : ''}
              .{' '}
              <Link className="link" to="/admin/products">
                Add them in Products
              </Link>
            </Callout>
          )}
          <div className="stats">
            <StatCard
              icon="cash"
              label="Profit"
              value={formatPrice(data.profit.amount)}
              tone={data.profit.amount < 0 ? 'danger' : data.profit.amount > 0 ? 'ok' : undefined}
              hint={
                data.profit.margin == null
                  ? 'Add purchase prices to see it'
                  : `${data.profit.margin}% margin · ${data.profit.orders} order${data.profit.orders === 1 ? '' : 's'}`
              }
            />
            <StatCard
              icon="cash"
              label="Revenue"
              value={formatPrice(data.revenue)}
              hint="Orders except cancelled"
            />
            {taxOn && (
              <StatCard
                icon="percent"
                label="Sales tax collected"
                value={formatPrice(data.taxCollected || 0)}
                hint={days ? `Last ${days} days` : 'All time'}
                to="/admin/tax"
              />
            )}
            <StatCard
              icon="tag"
              label="Given as discounts"
              value={formatPrice(data.discountsGiven)}
              hint="Sales, bundles and codes"
            />
            <StatCard
              icon="box"
              label="Orders"
              value={data.orders}
              hint={days ? `Last ${days} days` : 'All time'}
              to="/admin/orders"
            />
            <StatCard
              icon="clock"
              label="Waiting to confirm"
              value={data.pending}
              tone={data.pending ? 'warn' : undefined}
              hint="New orders you haven’t confirmed"
              to="/admin/orders"
            />
            <StatCard
              icon="tag"
              label="Products"
              value={data.products}
              hint="In your catalogue"
              to="/admin/products"
            />
            <StatCard
              icon="sliders"
              label="Low stock variants"
              value={data.lowStock}
              tone={data.lowStock ? 'warn' : undefined}
              hint="3 or fewer left"
            />
            <StatCard
              icon="users"
              label="Customers"
              value={data.customers}
              hint="With an account"
              to="/admin/customers"
            />
          </div>

          <div className="quick">
            {QUICK.map(([to, label, icon]) => (
              <Link key={to} to={to} className="quick-item">
                <Icon name={icon} />
                <span>{label}</span>
                <Icon name="right" />
              </Link>
            ))}
          </div>

          <div className="row between" style={{ margin: '24px 0 10px' }}>
            <h2>Recent orders</h2>
            <Link className="link" to="/admin/orders">
              See all orders →
            </Link>
          </div>
          <DataTable
            columns={COLUMNS}
            rows={data.recent}
            empty={{
              icon: 'box',
              title: 'No orders yet',
              text: 'When a customer checks out, the order shows up here and you get a chance to confirm it.',
            }}
          />
        </div>
      )}
    </>
  );
}
