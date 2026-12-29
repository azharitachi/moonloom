import { useEffect, useState } from 'react';
import { withDetails } from '../../shared/components/ui/FormSection.jsx';
import { adminApi } from '../api/adminApi.js';
import BranchForm from '../components/branches/BranchForm.jsx';
import BranchStaff from '../components/branches/BranchStaff.jsx';
import BranchStock from '../components/branches/BranchStock.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { loadStaffPart } from '../../shared/lib/siteStore.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';

const COLUMNS = [
  {
    key: 'name',
    label: 'Branch',
    primary: true,
    render: (value) => (
      <>
        <strong>{value.name}</strong>
        <br />
        <span className="muted">
          {value.address}
          {value.city ? `, ${value.city}` : ''}
        </span>
      </>
    ),
  },
  {
    key: 'how',
    label: 'Serves',
    render: (value) =>
      [value.delivers && 'Delivery', value.pickup && 'Pickup'].filter(Boolean).join(' + '),
  },
  { key: 'open_orders', label: 'Open orders', align: 'right' },
  { key: 'units', label: 'Units in stock', align: 'right' },
  { key: 'staff', label: 'Logins', align: 'right' },
  {
    key: 'is_active',
    label: 'Status',
    render: (value) => (
      <Badge tone={value.is_active ? 'ok' : 'neutral'}>{value.is_active ? 'Open' : 'Paused'}</Badge>
    ),
  },
];

function AdminBranches() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null); // {} = new
  const [tab, setTab] = useState('details');
  const [justAdded, setJustAdded] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const { stock, pos } = useSettings();
  const load = () =>
    adminApi.branches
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
          title="Branches"
          subtitle="Orders go to the physical store nearest to the customer."
        >
          <Button size="sm" disabled>
            <Icon name="plus" /> Add branch
          </Button>
        </PageHeader>
        {error ? <ErrorMessage message={error} /> : <TableSkeleton />}
      </>
    );
  if (!data.enabled)
    return (
      <>
        <PageHeader
          title="Branches"
          subtitle="Orders go to the physical store nearest to the customer."
        />
        <Callout tone="info" title="Branches are not switched on for this store">
          Ask your service provider to turn on branches. Until then the store works as an
          online-only shop.
        </Callout>
      </>
    );
  const full = data.limit > 0 && data.used >= data.limit;

  const open = (value) => {
    setError('');
    setTab('details');
    setJustAdded(false);
    setEditing(value);
  };
  const save = async (body) => {
    const made = editing.id
      ? await adminApi.branches.update(editing.id, body)
      : await adminApi.branches.create(body);
    toast('Branch saved');
    const fresh = await adminApi.branches.list();
    setData(fresh);
    if (editing.id) {
      setEditing(fresh.items.find((item) => item.id === editing.id) || null);
      return;
    }
    // a new branch stays open on the next step, so setting it up is one flow
    const created =
      fresh.items.find((item) => item.id === (made?.id || made?.branch?.id)) ||
      fresh.items.find((item) => item.name === body.name);
    setJustAdded(!!created);
    setTab('staff');
    setEditing(created || null);
  };
  const remove = async () => {
    if (
      !(await confirm({
        title: `Delete “${editing.name}”?`,
        text: 'Its stock numbers and staff logins are deleted too. Past orders keep the branch name.',
        confirmLabel: 'Delete branch',
        danger: true,
      }))
    )
      return;
    try {
      await adminApi.branches.remove(editing.id);
      toast('Branch deleted');
      setEditing(null);
      load();
    } catch (failure) {
      setError(failure.message);
    }
  };

  const trackStock = async () => {
    if (
      !(await confirm({
        title: 'Turn on stock tracking?',
        text: 'Stock then changes only when you receive a delivery, count, or write off, so every change has a reason and a history, and products can have expiry dates. Numbers can no longer be typed in, and this cannot be turned off again.',
        confirmLabel: 'Turn on',
      }))
    )
      return;
    try {
      await adminApi.branches.trackStock();
      await loadStaffPart();
      toast('Stock tracking is on');
    } catch (failure) {
      setError(failure.message);
    }
  };

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle="Your physical stores. A delivery order goes to the nearest branch that has everything in the cart; pickup orders go to the branch the customer picks."
      >
        <Button size="sm" data-new disabled={full} onClick={() => open({})}>
          <Icon name="plus" /> Add branch
        </Button>
      </PageHeader>
      {data.limit > 0 && (
        <Callout tone={full ? 'warn' : 'info'}>
          {full
            ? `You have reached the ${data.limit} branches your plan allows. Contact support to raise the limit.`
            : `Using ${data.used} of ${data.limit} branches your plan allows.`}
        </Callout>
      )}
      {!stock && (
        <Callout tone="tip" title="Receive deliveries, count and write off stock">
          Turn on stock tracking to receive deliveries from suppliers, count your shelves, write off
          damaged or expired items, give products expiry dates and see a history of every change.
          <div style={{ marginTop: 8 }}>
            <Button
              size="sm"
              variant="soft"
              onClick={trackStock}
              data-testid="branches-track-stock"
            >
              Turn on stock tracking
            </Button>
          </div>
        </Callout>
      )}
      <ErrorMessage message={editing ? '' : error} />
      <DataTable
        columns={COLUMNS}
        rows={data.items}
        onRowClick={open}
        empty={{
          icon: 'pin',
          title: 'No branches yet',
          text: 'Add your first store. Until you do, customers cannot place orders.',
          action: 'Add a branch',
          onAction: () => open({}),
        }}
      />
      <Sheet
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing?.id ? editing.name : 'New branch'}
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
                  { value: 'stock', label: 'Stock' },
                  { value: 'staff', label: 'Staff' },
                ]}
              />
            )}
            {justAdded && editing.id && (
              <Callout tone="ok" title="Branch added">
                Next: give the person who runs it a login.
                {stock ? ' Then receive its first delivery under Stock.' : ''}
                {pos ? ' Cashiers for the till are added under In-store.' : ''}
              </Callout>
            )}
            {tab === 'details' && (
              <BranchForm
                key={editing.id || 'new'}
                initial={editing.id ? editing : undefined}
                first={data.used === 0}
                onSave={save}
                onCancel={() => setEditing(null)}
              />
            )}
            {editing.id && tab === 'stock' && <BranchStock branch={editing} onSaved={load} />}
            {editing.id && tab === 'staff' && <BranchStaff branch={editing} onChanged={load} />}
            <ErrorMessage message={error} />
            {editing.id && tab === 'details' && (
              <div className="danger-zone">
                <div>
                  <b>Delete this branch</b>
                  <small>Not possible while it has open orders; pause it instead.</small>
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

export default withDetails(AdminBranches);
