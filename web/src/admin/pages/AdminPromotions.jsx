import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import LimitNote from '../components/LimitNote.jsx';
import { useLimit } from '../hooks/useLimit.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { formatDateTime, formatPrice } from '../../shared/lib/format.js';

export const KIND_LABEL = {
  product: 'Products',
  variant: 'Specific variants',
  bundle: 'Bundle',
  order: 'Whole order',
};
const offerLabel = (discount) =>
  discount.type === 'percent'
    ? `${discount.value}% off`
    : discount.type === 'amount'
      ? `${formatPrice(discount.value)} off`
      : `Bundle ${formatPrice(discount.value)}`;
const STATUS = {
  live: ['ok', 'Live'],
  scheduled: ['info', 'Scheduled'],
  ended: ['neutral', 'Ended'],
  off: ['neutral', 'Switched off'],
  used_up: ['warn', 'Used up'],
};
const FILTERS = [
  ['', 'All'],
  ['live', 'Live'],
  ['scheduled', 'Scheduled'],
  ['ended', 'Ended'],
];

const when = (days) => {
  if (!days.starts_at && !days.ends_at) return 'Always on';
  return `${days.starts_at ? formatDateTime(days.starts_at) : 'Now'} → ${days.ends_at ? formatDateTime(days.ends_at) : 'No end'}`;
};

export default function AdminPromotions() {
  const nav = useNavigate();
  const { data, loading, error } = useFetch(() => adminApi.discounts.list(), []);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const all = data?.items || [];
  const lim = useLimit('promotions', all.length);
  const needle = query.trim().toLowerCase();
  const rows = all.filter(
    (item) =>
      (!status || item.status === status) &&
      (!needle || `${item.name} ${item.code || ''}`.toLowerCase().includes(needle)),
  );
  const columns = [
    {
      key: 'name',
      label: 'Promotion',
      primary: true,
      render: (payload) => (
        <>
          <strong>{payload.name}</strong>
          {payload.badge && (
            <>
              {' '}
              <Badge tone="info">{payload.badge}</Badge>
            </>
          )}
        </>
      ),
    },
    {
      key: 'kind',
      label: 'Applies to',
      render: (payload) =>
        `${KIND_LABEL[payload.kind]}${payload.kind !== 'order' ? ` (${payload.item_count})` : ''}`,
    },
    { key: 'type', label: 'Discount', render: offerLabel },
    { key: 'starts_at', label: 'When', render: when },
    {
      key: 'code',
      label: 'Code',
      render: (payload) => (payload.code ? <code>{payload.code}</code> : 'Automatic'),
    },
    {
      key: 'used_count',
      label: 'Used',
      align: 'right',
      render: (payload) =>
        payload.usage_limit ? `${payload.used_count} / ${payload.usage_limit}` : payload.used_count,
    },
    {
      key: 'status',
      label: 'Status',
      render: (payload) => (
        <Badge tone={STATUS[payload.status][0]}>{STATUS[payload.status][1]}</Badge>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        title="Promotions"
        subtitle="Discounts and bundles for special occasions. Set the dates once and they start and stop on their own."
      >
        <Button data-new disabled={lim.full} onClick={() => nav('/admin/promotions/new')}>
          New promotion
        </Button>
      </PageHeader>
      <LimitNote lim={lim} word="promotions" />
      <Callout tone="info">
        Offers without a code apply automatically while they are live. Offers with a code apply only
        when the shopper types it at checkout.
      </Callout>
      <div style={{ height: 14 }} />
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search by name or code…"
        summary={loading ? '' : `${rows.length} of ${all.length} promotions`}
      >
        {FILTERS.map(([value, line]) => (
          <Chip key={value} active={status === value} onClick={() => setStatus(value)}>
            {line}
          </Chip>
        ))}
      </Toolbar>
      <ErrorMessage message={error} />
      {loading ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          onRowClick={(payload) => nav(`/admin/promotions/${payload.id}`)}
          empty={{
            icon: 'tag',
            title: all.length ? 'No promotion matches' : 'No promotions yet',
            text: all.length
              ? 'Try another status or search.'
              : 'Create your first sale, bundle or coupon code.',
            action: all.length ? undefined : 'New promotion',
            to: '/admin/promotions/new',
          }}
        />
      )}
    </>
  );
}
