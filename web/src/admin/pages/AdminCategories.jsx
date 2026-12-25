import { useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import CategoryForm from '../components/CategoryForm.jsx';
import DataTable from '../components/DataTable.jsx';
import LimitNote from '../components/LimitNote.jsx';
import { useLimit } from '../hooks/useLimit.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useDebounce } from '../../shared/hooks/useDebounce.js';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';

const COLUMNS = [
  {
    key: 'image_url',
    label: 'Image',
    media: true,
    render: (item) =>
      item.image_url ? (
        <img className="mini round" src={item.image_url} alt="" />
      ) : (
        <span className="mini round ph" />
      ),
  },
  { key: 'name', label: 'Category', primary: true },
  { key: 'sort_order', label: 'Position', align: 'right' },
  {
    key: 'is_active',
    label: 'Store',
    render: (item) => (
      <Badge tone={item.is_active ? 'ok' : 'neutral'}>
        {item.is_active ? 'Visible' : 'Hidden'}
      </Badge>
    ),
  },
];

export default function AdminCategories() {
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const list = useInfiniteList(
    (page) => adminApi.categories.list({ q: dq, page, limit: 20 }),
    [dq],
  );
  const { items, total, loading, error, reload } = list;
  const lim = useLimit('categories', total);
  const [editing, setEditing] = useState(null);
  const [problem, setProblem] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const save = async (body) => {
    if (editing.id) await adminApi.categories.update(editing.id, body);
    else await adminApi.categories.create(body);
    toast('Category saved');
    setEditing(null);
    reload();
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: `Delete “${editing.name}”?`,
        text: 'Products in this category are kept, but they will no longer belong to any category.',
        confirmLabel: 'Delete category',
        danger: true,
      }))
    )
      return;
    try {
      await adminApi.categories.remove(editing.id);
      toast('Category deleted');
      setEditing(null);
      reload();
    } catch (failure) {
      setProblem(failure.message);
      setEditing(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Categories"
        subtitle="The groups shoppers browse by, like “Dresses” or “Shoes”. Each product belongs to one category."
      >
        <Button
          size="sm"
          data-new
          disabled={lim.full}
          onClick={() => {
            setProblem('');
            setEditing({});
          }}
        >
          <Icon name="plus" /> Add category
        </Button>
      </PageHeader>
      <LimitNote lim={lim} word="categories" />
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search categories…"
        summary={!loading || items.length ? `${total} categor${total === 1 ? 'y' : 'ies'}` : ''}
      />
      <ErrorMessage message={error || problem} />
      {loading && !items.length ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={COLUMNS}
          rows={items}
          onRowClick={setEditing}
          empty={
            dq
              ? { icon: 'search', title: `No category matches “${dq}”` }
              : {
                  icon: 'grid',
                  title: 'No categories yet',
                  text: 'Create a few so shoppers can browse your products by type.',
                  action: 'Add a category',
                  onAction: () => setEditing({}),
                }
          }
        />
      )}
      {items.length > 0 && (
        <InfiniteSentinel
          more={list.more}
          loading={loading}
          onMore={list.loadMore}
          endText={`All ${total} categories shown`}
        />
      )}
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit category' : 'New category'}
        variant="drawer"
      >
        {editing && (
          <div className="stack" style={{ gap: 16 }}>
            <CategoryForm
              key={editing.id || 'new'}
              initial={editing.id ? editing : undefined}
              onSave={save}
              onCancel={() => setEditing(null)}
            />
            {editing.id && (
              <div className="danger-zone">
                <div>
                  <b>Delete this category</b>
                  <small>This can’t be undone.</small>
                </div>
                <Button variant="danger" size="sm" onClick={remove}>
                  <Icon name="trash" /> Delete
                </Button>
              </div>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
