import { useState, useEffect } from 'react';
import { adminApi } from '../api/adminApi.js';
import FilterCard from '../components/FilterCard.jsx';
import FilterLookCard from '../components/FilterLookCard.jsx';
import FilterEditor from '../components/FilterEditor.jsx';
import DevicePreview from '../components/appearance/DevicePreview.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { setIn } from '../lib/setIn.js';
import { useFetch } from '../../shared/hooks/useFetch.js';

const NEW_FILTER = {
  id: null,
  label: '',
  type: 'custom',
  display: 'chips',
  is_active: true,
  collapsed: false,
  values: [],
};

export default function AdminFilters() {
  const { data, loading, error, reload } = useFetch(() => adminApi.filters.list(), []);
  const [editing, setEditing] = useState(null);
  const [version, setVersion] = useState(0);
  const [problem, setProblem] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const [cfg, setCfg] = useState(null);
  const [savedLook, setSavedLook] = useState(null);
  useEffect(() => {
    adminApi.appearance
      .get()
      .then(({ config }) => {
        setCfg(config);
        setSavedLook(config.filter_ui);
      })
      .catch((failure) => setProblem(failure.message));
  }, []);
  const items = data?.items || [];
  const max = data?.max || 10;
  const full = items.length >= max;

  const refresh = () => {
    reload();
    setVersion((previousVersion) => previousVersion + 1);
  };
  const guard = async (fn) => {
    setProblem('');
    try {
      await fn();
      refresh();
    } catch (failure) {
      setProblem(failure.message);
    }
  };

  const move = (index, payload) => {
    const ids = items.map((item) => item.id);
    [ids[index], ids[index + payload]] = [ids[index + payload], ids[index]];
    guard(() => adminApi.filters.reorder(ids));
  };
  const toggle = (item, is_active) =>
    guard(() =>
      adminApi.filters.update(item.id, {
        label: item.label,
        display: item.display,
        collapsed: item.collapsed,
        is_active,
      }),
    );
  const save = async (body) => {
    if (editing.id) await adminApi.filters.update(editing.id, body);
    else await adminApi.filters.create({ ...body, type: 'custom' });
    toast(editing.id ? 'Filter saved' : 'Filter created');
    setEditing(null);
    refresh();
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: `Delete “${editing.label}”?`,
        text: 'The filter and all its options are removed from every product. The products themselves are not touched.',
        confirmLabel: 'Delete filter',
        danger: true,
      }))
    )
      return;
    guard(async () => {
      await adminApi.filters.remove(editing.id);
      setEditing(null);
      toast('Filter deleted');
    });
  };

  return (
    <>
      <PageHeader
        title="Filters"
        subtitle="The filter panel on your shop page. Decide which filters shoppers see, in what order, and how each one looks."
      >
        <Button size="sm" data-new disabled={full} onClick={() => setEditing(NEW_FILTER)}>
          <Icon name="plus" /> New filter
        </Button>
      </PageHeader>
      <ErrorMessage message={problem || error} />
      {loading && !data ? (
        <PageSkeleton />
      ) : (
        <div className="filters-layout">
          <div className="stack" style={{ gap: 10 }}>
            <div className="fcount">
              <div className="progress">
                <span
                  style={{
                    width: `${(items.length / max) * 100}%`,
                    background: full ? 'var(--danger)' : 'var(--primary)',
                  }}
                />
              </div>
              <span>
                <b>
                  {items.length} of {max}
                </b>{' '}
                filters used{full ? ' — delete or switch one off to add another.' : '.'}
              </span>
            </div>
            <Callout tone="tip">
              Use the arrows to change the order shoppers see. Click a filter to edit it, or use its
              switch to hide it without losing anything. Each filter shows the 5 most popular
              options first, with “Show more” for the rest.
            </Callout>
            {items.map((item, index) => (
              <FilterCard
                key={item.id}
                filter={item}
                first={index === 0}
                last={index === items.length - 1}
                onMove={(payload) => move(index, payload)}
                onToggle={(value) => toggle(item, value)}
                onEdit={() => setEditing(item)}
              />
            ))}
            {cfg && (
              <FilterLookCard
                cfg={cfg}
                set={(path, value) => setCfg((previousCfg) => setIn(previousCfg, path, value))}
                saved={savedLook}
                onSaved={(values) => {
                  setSavedLook(values.filter_ui);
                  setVersion((previousVersion) => previousVersion + 1);
                }}
              />
            )}
            <Callout tone="info" title="Next step after creating a filter">
              Open a product and tag it under “Filters &amp; attributes”. Products without a tag
              won’t appear when shoppers pick that option.
            </Callout>
          </div>
          <aside className="filters-preview">
            <h2 className="card-title">
              Live preview <span className="muted">— what shoppers see</span>
            </h2>
            {cfg && (
              <DevicePreview
                cfg={cfg}
                pages={[{ value: '/shop', label: 'Shop' }]}
                reloadKey={version}
                initialDevice="desktop"
              />
            )}
          </aside>
        </div>
      )}
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? `Edit ${editing.label}` : 'New filter'}
        variant="drawer"
      >
        {editing && (
          <FilterEditor
            key={editing.id || 'new'}
            filter={editing}
            onSave={save}
            onDelete={remove}
            onCancel={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  );
}
