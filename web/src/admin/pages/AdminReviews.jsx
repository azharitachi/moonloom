import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import { useAccess } from '../hooks/useAccess.jsx';
import DataTable from '../components/DataTable.jsx';
import Badge from '../components/ui/Badge.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useDebounce } from '../../shared/hooks/useDebounce.js';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';
import { formatDate } from '../../shared/lib/format.js';

const STATUS = [
  ['', 'All'],
  ['visible', 'Shown'],
  ['hidden', 'Hidden'],
];

// Every review shoppers wrote. A hidden review is not shown on the product page and does not count towards its rating.
export default function AdminReviews() {
  const { can } = useAccess();
  const toast = useToast();
  const confirm = useConfirm();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const search = useDebounce(query, 300);
  const list = useInfiniteList(
    (page) => adminApi.reviews.list({ q: search, status, page }),
    [search, status],
  );
  const [problem, setProblem] = useState('');

  const run = async (job, done) => {
    setProblem('');
    try {
      await job();
      toast(done);
      list.reload();
    } catch (failure) {
      setProblem(failure.message);
    }
  };
  const remove = async (review) => {
    if (
      !(await confirm({
        title: 'Delete this review?',
        text: `${review.author}’s review of “${review.product_name}” will be removed for good. To keep it but stop showing it, hide it instead.`,
        confirmLabel: 'Delete review',
        danger: true,
      }))
    )
      return;
    run(() => adminApi.reviews.remove(review.id), 'Review deleted');
  };

  const columns = [
    { key: 'product_name', label: 'Product', primary: true },
    {
      key: 'rating',
      label: 'Rating',
      render: (item) => `${'★'.repeat(item.rating)}${'☆'.repeat(5 - item.rating)}`,
    },
    {
      key: 'comment',
      label: 'Review',
      render: (item) => (
        <span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{item.comment}</span>
      ),
    },
    {
      key: 'author',
      label: 'By',
      render: (item) => (
        <>
          {item.author} <span className="muted">{item.user_id ? '(account)' : '(guest)'}</span>
        </>
      ),
    },
    { key: 'created_at', label: 'Date', render: (item) => formatDate(item.created_at) },
    {
      key: 'hidden',
      label: 'Status',
      render: (item) => (
        <Badge tone={item.hidden ? 'neutral' : 'ok'}>{item.hidden ? 'Hidden' : 'Shown'}</Badge>
      ),
    },
    {
      key: 'actions',
      label: '',
      render: (item) => (
        <span className="row" style={{ gap: 6 }}>
          {can('reviews.edit') && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                run(
                  () =>
                    item.hidden ? adminApi.reviews.show(item.id) : adminApi.reviews.hide(item.id),
                  item.hidden ? 'Review is shown again' : 'Review hidden',
                )
              }
            >
              {item.hidden ? 'Show' : 'Hide'}
            </Button>
          )}
          {can('reviews.delete') && (
            <Button size="sm" variant="ghost" onClick={() => remove(item)}>
              Delete
            </Button>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Reviews"
        subtitle="What shoppers say about your products. Hide a review you don’t want shown; it stops counting towards the product’s rating."
      />
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search product, name or words in the review…"
        summary={!list.loading || list.items.length ? `${list.total} reviews` : ''}
      >
        {STATUS.map(([value, line]) => (
          <Chip key={value} active={status === value} onClick={() => setStatus(value)}>
            {line}
          </Chip>
        ))}
      </Toolbar>
      <ErrorMessage message={list.error || problem} />
      {list.loading && !list.items.length ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={columns}
          rows={list.items}
          empty={{
            icon: 'star',
            title: search || status ? 'No review matches' : 'No reviews yet',
            text: 'Shoppers can rate and review a product from its page.',
          }}
        />
      )}
      {list.items.length > 0 && (
        <InfiniteSentinel
          more={list.more}
          loading={list.loading}
          onMore={list.loadMore}
          endText={`All ${list.total} reviews shown`}
        />
      )}
    </>
  );
}
