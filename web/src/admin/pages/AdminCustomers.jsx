import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import Badge from '../components/ui/Badge.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import { formatDate, formatPrice } from '../../shared/lib/format.js';

const COLUMNS = [
  { key: 'name', label: 'Name', primary: true },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone', render: (item) => item.phone || '—' },
  { key: 'order_count', label: 'Orders', align: 'right' },
  { key: 'spent', label: 'Spent', align: 'right', render: (item) => formatPrice(item.spent || 0) },
  {
    key: 'last_order_at',
    label: 'Last order',
    render: (item) => (item.last_order_at ? formatDate(item.last_order_at) : '—'),
  },
  {
    key: 'accepts_offers',
    label: 'Offers',
    render: (item) => (
      <Badge tone={item.accepts_offers ? 'ok' : 'neutral'}>
        {item.accepts_offers ? 'Opted in' : 'No'}
      </Badge>
    ),
  },
  { key: 'created_at', label: 'Joined', render: (item) => formatDate(item.created_at) },
];

export default function AdminCustomers() {
  const { data, loading, error } = useFetch(() => adminApi.customers(), []);
  const [query, setQuery] = useState('');
  const [seg, setSeg] = useState('');
  const nav = useNavigate();
  const all = data?.items || [];
  const needle = query.trim().toLowerCase();
  const SEGS = {
    offers: (item) => item.accepts_offers,
    repeat: (item) => item.order_count >= 2,
    none: (item) => !item.order_count,
  };
  const rows = all.filter(
    (item) =>
      (!seg || SEGS[seg](item)) &&
      (!needle || `${item.name} ${item.email} ${item.phone || ''}`.toLowerCase().includes(needle)),
  );
  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="People who created an account. Click a customer to see their preferences, shopping habits and orders."
      />
      <Callout tone="info">
        Shoppers who check out as a guest don’t appear here. You’ll find them under Orders.
      </Callout>
      <div style={{ height: 14 }} />
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search name, email or phone…"
        summary={loading ? '' : `${rows.length} of ${all.length} customers`}
      >
        {[
          ['', 'All'],
          ['offers', 'Accepts offers'],
          ['repeat', 'Repeat buyers'],
          ['none', 'No orders'],
        ].map(([value, line]) => (
          <Chip key={value} active={seg === value} onClick={() => setSeg(value)}>
            {line}
          </Chip>
        ))}
      </Toolbar>
      <ErrorMessage message={error} />
      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={COLUMNS}
          rows={rows}
          onRowClick={(item) => nav(`/admin/customers/${item.id}`)}
          empty={{
            icon: 'users',
            title: needle ? 'No customer matches' : 'No registered customers yet',
            text: needle
              ? 'Try a different name, email or phone.'
              : 'When someone signs up on your store, they show up here.',
          }}
        />
      )}
    </>
  );
}
