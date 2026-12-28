import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccess } from '../hooks/useAccess.jsx';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import LimitNote from '../components/LimitNote.jsx';
import { useLimit } from '../hooks/useLimit.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { comingLabel, isUpcoming } from '../../shared/lib/launch.js';
import Badge from '../components/ui/Badge.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import { useDebounce } from '../../shared/hooks/useDebounce.js';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';
import { formatPrice } from '../../shared/lib/format.js';

const QUICK = [
  ['', 'All'],
  ['visible', 'Visible'],
  ['hidden', 'Hidden'],
  ['out', 'Out of stock'],
  ['low', 'Low stock'],
  ['sale', 'On sale'],
  ['featured', 'Recommended'],
  ['archived', 'Archived'],
];

const stockPill = (product) => {
  const number = product.total_stock ?? product.stock;
  if (number === undefined || number === null) return '—';
  return (
    <Badge tone={number <= 0 ? 'danger' : number <= 3 ? 'warn' : 'ok'}>
      {number <= 0 ? 'Out of stock' : `${number} in stock`}
    </Badge>
  );
};

const availablePill = (product) => {
  const number = product.total_stock ?? product.stock;
  if (number === undefined || number === null) return '—';
  return (
    <Badge tone={number <= 0 ? 'danger' : 'ok'}>
      {number <= 0 ? 'Not available' : 'Available'}
    </Badge>
  );
};

const COLUMNS = [
  {
    key: 'image',
    label: 'Photo',
    media: true,
    render: (product) => <img className="mini" src={product.images?.[0] || ''} alt="" />,
  },
  { key: 'name', label: 'Product', primary: true },
  { key: 'category_name', label: 'Category', render: (item) => item.category_name || '—' },
  {
    key: 'price',
    label: 'Price',
    align: 'right',
    render: (product) =>
      product.launch?.price_tba
        ? 'To be announced'
        : product.price_on_request
          ? 'Contact for price'
          : formatPrice(product.price),
  },
  { key: 'stock', label: 'Stock', render: stockPill },
  {
    key: 'is_active',
    label: 'Store',
    render: (item) =>
      item.archived_at ? (
        <Badge tone="neutral">Archived</Badge>
      ) : isUpcoming(item.launch) && item.is_active ? (
        <Badge tone="warn">{comingLabel(item.launch)}</Badge>
      ) : (
        <Badge tone={item.is_active ? 'ok' : 'neutral'}>
          {item.is_active ? 'Visible' : 'Hidden'}
        </Badge>
      ),
  },
];

export default function AdminProducts() {
  const { can } = useAccess();
  const { branches, warehouses, stock, restaurant } = useSettings();
  // a restaurant has a menu, not stock: availability instead of counts
  const columns = restaurant
    ? COLUMNS.map((column) =>
        column.key === 'stock' ? { ...column, label: 'Menu', render: availablePill } : column,
      )
    : COLUMNS;
  const quickList = restaurant
    ? QUICK.filter(([value]) => value !== 'low').map(([value, line]) =>
        value === 'out' ? [value, 'Not available'] : [value, line],
      )
    : QUICK;
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState('');
  const dq = useDebounce(query, 300);
  const navigate = useNavigate();
  const list = useInfiniteList(
    (page) => adminApi.products.list({ q: dq, quick, page, limit: 20 }),
    [dq, quick],
  );
  const { items, total, loading, error } = list;
  const lim = useLimit('products', total);
  return (
    <>
      <PageHeader
        title="Products"
        subtitle={
          restaurant
            ? 'Every dish on your menu. Click one to change its photos, price and portions. Mark what has run out under Menu.'
            : 'Everything you sell. Click a product to change its photos, price, sizes, colours and stock.'
        }
      >
        {can('products.edit_prices') && (
          <Button variant="ghost" size="sm" to="/admin/products/prices">
            <Icon name="tag" /> Update prices
          </Button>
        )}
        {can('import.edit') && (
          <Button variant="ghost" size="sm" to="/admin/import">
            <Icon name="upload" /> Import Excel
          </Button>
        )}
        {!can('products.add') ? null : lim.full ? (
          <Button size="sm" disabled>
            <Icon name="plus" /> Add product
          </Button>
        ) : (
          <Button size="sm" data-new to="/admin/products/new">
            <Icon name="plus" /> Add product
          </Button>
        )}
      </PageHeader>
      <LimitNote lim={lim} word="products" />
      {branches && (
        <Callout tone="tip" title="Stock here is what your branches hold">
          A product can only be sold from a branch.{' '}
          {warehouses
            ? 'Stock you receive at a warehouse stays there until you move it to a branch (Stock → Transfers), so it shows as out of stock until then.'
            : stock
              ? 'Receive stock for a branch under Stock.'
              : 'Add stock to a branch under Branches → Stock.'}
        </Callout>
      )}
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search by product name…"
        summary={
          !loading || items.length
            ? `${total} product${total === 1 ? '' : 's'}${dq ? ` matching “${dq}”` : ''}`
            : ''
        }
      >
        {quickList.map(([value, line]) => (
          <Chip key={value} active={quick === value} onClick={() => setQuick(value)}>
            {line}
          </Chip>
        ))}
      </Toolbar>
      <ErrorMessage message={error} />
      {loading && !items.length ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          onRowClick={(item) => navigate(`/admin/products/${item.id}`)}
          empty={
            dq || quick
              ? {
                  icon: 'search',
                  title: dq ? `Nothing matches “${dq}”` : 'No products in this group',
                  text: dq
                    ? 'Check the spelling or search a shorter word.'
                    : 'Pick All to see every product.',
                }
              : {
                  icon: 'tag',
                  title: 'No products yet',
                  text: 'Add your first product, or bring many at once from an Excel file.',
                  action: 'Add a product',
                  to: '/admin/products/new',
                }
          }
        />
      )}
      {items.length > 0 && (
        <InfiniteSentinel
          more={list.more}
          loading={loading}
          onMore={list.loadMore}
          endText={`All ${total} products shown`}
        />
      )}
    </>
  );
}
