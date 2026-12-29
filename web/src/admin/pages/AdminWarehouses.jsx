import { useEffect, useState } from 'react';
import { withDetails } from '../../shared/components/ui/FormSection.jsx';
import FoldedFields from '../../shared/components/ui/FoldedFields.jsx';
import { adminApi } from '../api/adminApi.js';
import BranchStaff from '../components/branches/BranchStaff.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';

const COLUMNS = [
  {
    key: 'name',
    label: 'Warehouse',
    primary: true,
    render: (item) => (
      <>
        <strong>{item.name}</strong>
        {item.is_central && (
          <>
            {' '}
            <Badge tone="info">Central</Badge>
          </>
        )}
        <br />
        <span className="muted">{[item.address, item.city].filter(Boolean).join(', ') || '—'}</span>
      </>
    ),
  },
  { key: 'units', label: 'Units in stock', align: 'right' },
  { key: 'lines', label: 'Products', align: 'right' },
  { key: 'staff', label: 'Logins', align: 'right' },
  {
    key: 'is_active',
    label: 'Status',
    render: (item) => (
      <Badge tone={item.is_active ? 'ok' : 'neutral'}>{item.is_active ? 'Open' : 'Paused'}</Badge>
    ),
  },
];
const EMPTY = { name: '', code: '', city: '', address: '', phone: '', is_active: true };

function AdminWarehouses() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [tab, setTab] = useState('details');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const load = () =>
    adminApi.warehouses
      .list()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);
  if (!data)
    return (
      <>
        <PageHeader
          title="Warehouses"
          subtitle="Hold stock centrally and send it to your branches."
        >
          <Button size="sm" disabled>
            <Icon name="plus" /> Add warehouse
          </Button>
        </PageHeader>
        {error ? <ErrorMessage message={error} /> : <TableSkeleton />}
      </>
    );
  if (!data.enabled)
    return (
      <>
        <PageHeader
          title="Warehouses"
          subtitle="Hold stock centrally and send it to your branches."
        />
        <Callout tone="info" title="Warehouses are not switched on for this store">
          Ask your service provider to turn them on. Warehouses need Branches to be on first.
        </Callout>
      </>
    );
  const full = data.limit > 0 && data.used >= data.limit;
  const open = (item) => {
    setError('');
    setTab('details');
    setEditing(item);
    setForm(
      item.id
        ? {
            ...EMPTY,
            ...item,
            code: item.code || '',
            city: item.city || '',
            address: item.address || '',
            phone: item.phone || '',
          }
        : EMPTY,
    );
  };
  const set = (patch) => setForm((previousForm) => ({ ...previousForm, ...patch }));
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (editing.id) await adminApi.warehouses.update(editing.id, form);
      else await adminApi.warehouses.create(form);
      toast('Warehouse saved');
      const fresh = await adminApi.warehouses.list();
      setData(fresh);
      setEditing(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: `Delete “${editing.name}”?`,
        text: 'Only possible when it holds no stock and has no open transfers. Its logins are removed too.',
        confirmLabel: 'Delete warehouse',
        danger: true,
      }))
    )
      return;
    try {
      await adminApi.warehouses.remove(editing.id);
      toast('Warehouse deleted');
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <>
      <PageHeader
        title="Warehouses"
        subtitle="Places that hold stock but do not sell. Receive deliveries here, then send stock to your branches. The first one you add is the central warehouse."
      >
        <Button size="sm" data-new disabled={full} onClick={() => open({})}>
          <Icon name="plus" /> Add warehouse
        </Button>
      </PageHeader>
      {data.limit > 0 && (
        <Callout tone={full ? 'warn' : 'info'}>
          {full
            ? `You have reached the ${data.limit} warehouses your plan allows. Contact support to raise the limit.`
            : `Using ${data.used} of ${data.limit} warehouses your plan allows.`}
        </Callout>
      )}
      <ErrorMessage message={editing ? '' : error} />
      <DataTable
        columns={COLUMNS}
        rows={data.items}
        onRowClick={open}
        empty={{
          icon: 'truck',
          title: 'No warehouses yet',
          text: 'Add your central warehouse to start receiving stock.',
          action: 'Add a warehouse',
          onAction: () => open({}),
        }}
      />
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? editing.name : 'New warehouse'}
        variant="drawer"
      >
        {editing && (
          <div className="stack" style={{ gap: 16 }}>
            {editing.id && (
              <Segmented
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'details', label: 'Details' },
                  { value: 'staff', label: 'Staff' },
                ]}
              />
            )}
            {tab === 'details' && (
              <form className="form-grid" style={{ gap: 16 }} onSubmit={save} data-testid="wh-form">
                <Field
                  label="Warehouse name"
                  maxLength={80}
                  required
                  value={form.name}
                  onChange={(event) => set({ name: event.target.value })}
                  example="Central warehouse"
                  autoFocus
                  data-testid="wh-name"
                />
                <FoldedFields
                  title="Code, address, phone and status"
                  summary={
                    [form.code, form.city, form.phone].filter(Boolean).join(' · ') ||
                    'Short code, address, phone'
                  }
                  open={!!error}
                >
                  <Field
                    label="Short code"
                    optional
                    maxLength={12}
                    value={form.code}
                    onChange={(event) => set({ code: event.target.value })}
                    hint="Used on documents. Leave empty to skip."
                  />
                  <Field
                    label="Street address"
                    optional
                    maxLength={300}
                    value={form.address}
                    onChange={(event) => set({ address: event.target.value })}
                  />
                  <Field
                    label="City"
                    optional
                    maxLength={80}
                    value={form.city}
                    onChange={(event) => set({ city: event.target.value })}
                  />
                  <Field
                    label="Phone"
                    phone
                    optional
                    maxLength={20}
                    value={form.phone}
                    onChange={(event) => set({ phone: event.target.value })}
                  />
                  <div className="asec-row">
                    <span>
                      <b>Open</b>
                      <small>A paused warehouse cannot receive or send stock.</small>
                    </span>
                    <Switch
                      label="Open"
                      checked={form.is_active}
                      onChange={(value) => set({ is_active: value })}
                    />
                  </div>
                </FoldedFields>
                <ErrorMessage message={error} />
                <div className="row">
                  <Button
                    type="button"
                    variant="ghost"
                    className="grow"
                    onClick={() => setEditing(null)}
                  >
                    Cancel
                  </Button>
                  <Button className="grow" loading={busy} data-testid="wh-save">
                    Save warehouse
                  </Button>
                </div>
                {editing.id && (
                  <div className="danger-zone">
                    <div>
                      <b>Delete this warehouse</b>
                      <small>Not possible while it holds stock.</small>
                    </div>
                    <Button type="button" variant="danger" size="sm" onClick={remove}>
                      <Icon name="trash" /> Delete
                    </Button>
                  </div>
                )}
              </form>
            )}
            {editing.id && tab === 'staff' && (
              <BranchStaff branch={editing} api={adminApi.warehouses} onChanged={load} />
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

export default withDetails(AdminWarehouses);
