import { useCallback, useEffect, useState } from 'react';
import { withDetails } from '../../shared/components/ui/FormSection.jsx';
import FoldedFields from '../../shared/components/ui/FoldedFields.jsx';
import { adminApi } from '../api/adminApi.js';
import CourierPanel from '../components/orders/CourierPanel.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Pagination from '../../shared/components/ui/Pagination.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useDebounce } from '../../shared/hooks/useDebounce.js';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { formatDate, formatPrice } from '../../shared/lib/format.js';
import { RTO_LABEL, SHIP_LABEL, SHIP_TONE } from '../../shared/lib/courier.js';

const TABS = ['parcels', 'returns', 'cash', 'setup'];
const MODE_LABEL = { mock: 'Practice', test: 'Test', live: 'Live' };

function AdminCouriers() {
  const [tab, setTab] = useTabParam(TABS);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      adminApi.couriers
        .overview()
        .then(setData)
        .catch((failure) => setError(failure.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  const counts = data?.counts || {};
  return (
    <div className="stack" style={{ gap: 16 }} data-testid="couriers-page">
      <PageHeader
        title="Couriers"
        subtitle="Book parcels with PostEx, TCS or Leopards from an order, follow them, and keep track of returned parcels and the cash couriers owe you."
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'parcels', label: 'Parcels' },
          { value: 'returns', label: counts.returns ? `Returns (${counts.returns})` : 'Returns' },
          { value: 'cash', label: counts.cod_waiting ? `Cash (${counts.cod_waiting})` : 'Cash' },
          { value: 'setup', label: 'Setup' },
        ]}
      />
      <ErrorMessage message={error} />
      {!data && !error ? (
        <TableSkeleton />
      ) : data ? (
        tab === 'setup' ? (
          <Setup accounts={data.accounts} onChange={(accounts) => setData({ ...data, accounts })} />
        ) : tab === 'cash' ? (
          <Cash onChanged={load} />
        ) : (
          <Parcels
            key={tab}
            view={tab === 'returns' ? 'returns' : 'all'}
            accounts={data.accounts}
            counts={counts}
            onChanged={load}
            goSetup={() => setTab('setup')}
          />
        )
      ) : null}
    </div>
  );
}

// ---- setup -----------------------------------------------------------------------------------------------------------------------
function Setup({ accounts, onChange }) {
  const [edit, setEdit] = useState(null);
  const any = accounts.some((account) => account.enabled);
  return (
    <div className="stack" style={{ gap: 12 }}>
      {!any && (
        <Callout tone="info" title="Choose the couriers you use">
          Set up one, two or all three. Only the ones you turn on appear when you book an order.
          Start in practice mode to try everything without a courier account.
        </Callout>
      )}
      {accounts.map((account) => (
        <div
          key={account.id}
          className="card row between"
          style={{ gap: 12, flexWrap: 'wrap' }}
          data-testid={`courier-${account.id}`}
        >
          <div className="stack" style={{ gap: 4 }}>
            <strong>{account.name}</strong>
            <span className="muted">{account.blurb}</span>
          </div>
          <div className="row" style={{ gap: 8 }}>
            {account.enabled ? (
              <Badge tone="ok">
                {MODE_LABEL[account.mode]}
                {account.is_default ? ' · default' : ''}
              </Badge>
            ) : (
              <Badge>Off</Badge>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEdit(account)}
              data-testid={`courier-setup-${account.id}`}
            >
              {account.enabled || account.ready ? 'Edit' : 'Set up'}
            </Button>
          </div>
        </div>
      ))}
      <SetupSheet account={edit} onClose={() => setEdit(null)} onSaved={onChange} />
    </div>
  );
}

function SetupSheet({ account, onClose, onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState(null);
  const toast = useToast();
  useEffect(() => {
    if (!account) return;
    setError('');
    setTest(null);
    setForm({
      enabled: account.enabled,
      mode: account.mode,
      is_default: account.is_default,
      credentials: Object.fromEntries(
        account.fields.map((field) => [field.key, field.secret ? '' : field.value || '']),
      ),
      settings: Object.fromEntries(
        account.settings.map((setting) => [setting.key, setting.value || '']),
      ),
    });
  }, [account]);
  if (!account || !form) return <Sheet open={false} />;
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const currentSave = await adminApi.couriers.save(account.id, form);
      onSaved(currentSave.accounts);
      toast(`${account.name} saved`);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const runTest = async () => {
    setBusy(true);
    setError('');
    setTest(null);
    try {
      await adminApi.couriers.save(account.id, form); // test what is on screen
      setTest(await adminApi.couriers.test(account.id));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${account.name} setup`}
      variant="drawer"
      footer={
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button loading={busy} onClick={save} data-testid="courier-save">
            Save
          </Button>
        </div>
      }
    >
      <div className="stack" style={{ gap: 14 }}>
        <div className="row between">
          <span>Use {account.name} for my orders</span>
          <Switch
            checked={form.enabled}
            onChange={(value) => setForm({ ...form, enabled: value })}
            label={`Use ${account.name}`}
          />
        </div>
        <div className="stack" style={{ gap: 6 }}>
          <span className="field-label">Mode</span>
          <Segmented
            value={form.mode}
            onChange={(mode) => setForm({ ...form, mode })}
            options={account.modes.map((mode) => ({ value: mode, label: MODE_LABEL[mode] }))}
          />
          <span className="muted">
            {form.mode === 'mock'
              ? 'Practice: parcels are not sent to the courier. You move them along by hand to see how everything works.'
              : form.mode === 'test'
                ? `Test: ${account.name}'s test side. Use the test keys they gave you.`
                : 'Live: real parcels, real cash on delivery.'}
          </span>
        </div>
        {account.fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            hint={field.help}
            type={field.secret ? 'password' : 'text'}
            autoComplete="off"
            placeholder={field.secret && field.set ? 'Saved. Leave empty to keep it.' : ''}
            value={form.credentials[field.key]}
            onChange={(event) =>
              setForm({
                ...form,
                credentials: { ...form.credentials, [field.key]: event.target.value },
              })
            }
            data-testid={`courier-field-${field.key}`}
          />
        ))}
        <FoldedFields
          title="More options"
          summary={
            form.is_default ? 'Chosen first for new parcels' : 'Pickup details and default courier'
          }
          open={!!error}
        >
          {account.settings.map((setting) => (
            <Field
              key={setting.key}
              label={setting.label}
              hint={setting.help}
              optional
              value={form.settings[setting.key]}
              onChange={(event) =>
                setForm({
                  ...form,
                  settings: { ...form.settings, [setting.key]: event.target.value },
                })
              }
              data-testid={`courier-setting-${setting.key}`}
            />
          ))}
          <div className="row between">
            <span>Make this the courier chosen first</span>
            <Switch
              checked={form.is_default}
              onChange={(value) => setForm({ ...form, is_default: value })}
              label="Default courier"
            />
          </div>
        </FoldedFields>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <Button
            size="sm"
            variant="ghost"
            loading={busy}
            onClick={runTest}
            data-testid="courier-test"
          >
            Save and test connection
          </Button>
          {test && (
            <span className="muted" data-testid="courier-test-result">
              {test.message}
            </span>
          )}
        </div>
        <ErrorMessage message={error} />
      </div>
    </Sheet>
  );
}

// ---- parcels and returns ---------------------------------------------------------------------------------------------------------
function Parcels({ view, accounts, counts, onChanged, goSetup }) {
  const [filter, setFilter] = useState(view === 'returns' ? 'returns' : 'all');
  const [courier, setCourier] = useState('');
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [saving, setSaving] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const toast = useToast();
  const load = useCallback(() => {
    adminApi.couriers
      .shipments({
        view: filter,
        courier: courier || undefined,
        q: dq || undefined,
        page,
        limit: 20,
      })
      .then((result) => {
        setRes(result);
        setError('');
      })
      .catch((failure) => setError(failure.message));
  }, [filter, courier, dq, page]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => setPage(1), [filter, courier, dq]);
  const enabled = accounts.filter((account) => account.enabled);
  const show = async (row) => {
    try {
      const result = await adminApi.orders.get(row.order_id);
      setOpen(result.order);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const act = async (fn, message) => {
    setSaving(true);
    try {
      const result = await fn();
      setOpen((previousOpen) => ({ ...previousOpen, ...result.order }));
      toast(message);
      load();
      onChanged();
      return result;
    } catch (failure) {
      setError(failure.message);
      throw failure;
    } finally {
      setSaving(false);
    }
  };
  const sync = async () => {
    setSyncing(true);
    try {
      const currentSync = await adminApi.couriers.sync();
      toast(
        currentSync.checked
          ? `Checked ${currentSync.checked} parcels, ${currentSync.changed} updates`
          : 'No live parcels to check',
      );
      load();
      onChanged();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSyncing(false);
    }
  };
  const columns = [
    { key: 'order_number', label: 'Order', primary: true },
    { key: 'customer_name', label: 'Customer' },
    {
      key: 'courier_name',
      label: 'Courier',
      render: (text) => `${text.courier_name}${text.mode === 'mock' ? ' (practice)' : ''}`,
    },
    { key: 'tracking_number', label: 'Tracking' },
    {
      key: 'status',
      label: 'Status',
      render: (status) => (
        <>
          <Badge tone={SHIP_TONE[status.status]}>{SHIP_LABEL[status.status]}</Badge>
          {status.rto_state !== 'none' && (
            <span className="muted" style={{ display: 'block' }}>
              {RTO_LABEL[status.rto_state]}
            </span>
          )}
          {status.attempts > 0 && status.status === 'delivery_failed' && (
            <span className="muted" style={{ display: 'block' }}>
              {status.attempts} failed {status.attempts === 1 ? 'attempt' : 'attempts'}
            </span>
          )}
        </>
      ),
    },
    {
      key: 'cod_amount',
      label: 'Cash',
      align: 'right',
      render: (text) => (text.cod_amount ? formatPrice(text.cod_amount) : '—'),
    },
    { key: 'booked_at', label: 'Booked', render: (text) => formatDate(text.booked_at) },
  ];
  return (
    <>
      {enabled.length === 0 && (
        <Callout tone="info" title="No courier is set up yet">
          Turn on PostEx, TCS or Leopards (or the practice mode) to book parcels from your orders.{' '}
          <Button size="sm" variant="ghost" onClick={goSetup} data-testid="go-setup">
            Set up a courier
          </Button>
        </Callout>
      )}
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Order, tracking number or customer"
        searchTestId="parcel-search"
        summary={res ? `${res.total} parcel${res.total === 1 ? '' : 's'}` : ''}
      >
        {view !== 'returns' && (
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              {
                value: 'active',
                label: counts.active ? `On the way (${counts.active})` : 'On the way',
              },
              { value: 'failed', label: counts.failed ? `Failed (${counts.failed})` : 'Failed' },
              { value: 'delivered', label: 'Delivered' },
            ]}
          />
        )}
        <Select
          label="Courier"
          value={courier}
          onChange={setCourier}
          options={[
            { value: '', label: 'All couriers' },
            ...accounts.map((account) => ({ value: account.id, label: account.name })),
          ]}
        />
        <Button
          size="sm"
          variant="ghost"
          loading={syncing}
          onClick={sync}
          data-testid="courier-sync"
        >
          Check for updates
        </Button>
        {enabled.length > 0 && view !== 'returns' && (
          <Button size="sm" onClick={() => setBulk(true)} data-testid="bulk-open">
            Book confirmed orders
          </Button>
        )}
      </Toolbar>
      <ErrorMessage message={error} />
      {!res ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={columns}
          rows={res.items}
          onRowClick={show}
          rowTestId="parcel-row"
          empty={{
            icon: 'truck',
            title: view === 'returns' ? 'No parcels coming back' : 'No parcels yet',
            text:
              view === 'returns'
                ? 'When a courier sends a parcel back, it appears here until you restock it.'
                : 'Book a parcel from an order and it shows up here.',
          }}
        />
      )}
      {res && res.total > res.limit && (
        <Pagination page={res.page} limit={res.limit} total={res.total} onChange={setPage} />
      )}
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? `Order ${open.order_number}` : 'Order'}
        variant="drawer"
      >
        {open && (
          <CourierPanel order={open} couriers={[]} customerRto={0} busy={saving} act={act} />
        )}
      </Sheet>
      {bulk && (
        <BulkSheet
          couriers={enabled}
          onClose={() => setBulk(false)}
          onDone={() => {
            load();
            onChanged();
          }}
        />
      )}
    </>
  );
}

function BulkSheet({ couriers, onClose, onDone }) {
  const [list, setList] = useState(null);
  const [courier, setCourier] = useState(
    couriers.find((currentCourier) => currentCourier.is_default)?.id || couriers[0]?.id || '',
  );
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    adminApi.orders
      .list({ status: 'confirmed', limit: 50 })
      .then((outcome) =>
        setList(
          (outcome.items || []).filter(
            (item) =>
              item.fulfilment?.method !== 'walkin' &&
              !(item.shipments || []).some(
                (shipment) => shipment.status !== 'cancelled' && shipment.rto_state !== 'received',
              ) &&
              (item.payment_method !== 'bank_transfer' || item.payment?.status === 'paid'),
          ),
        ),
      )
      .catch((failure) => setError(failure.message));
  }, []);
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      const shipBulk = await adminApi.orders.shipBulk({
        ids: list.map((item) => item.id),
        courier,
      });
      setResult(shipBulk);
      onDone();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title="Book confirmed orders" variant="drawer">
      <div className="stack" style={{ gap: 12 }} data-testid="bulk-sheet">
        {!list && !error && <TableSkeleton rows={3} />}
        {list && !result && (
          <>
            <p style={{ margin: 0 }} data-testid="bulk-count">
              {list.length === 0
                ? 'No confirmed orders are waiting for a courier. Bank transfer orders appear once they are marked as paid.'
                : `${list.length} confirmed ${list.length === 1 ? 'order is' : 'orders are'} ready to be booked.`}
            </p>
            {list.length > 0 && (
              <>
                <Select
                  label="Courier"
                  value={courier}
                  onChange={setCourier}
                  options={couriers.map((currentCourier) => ({
                    value: currentCourier.id,
                    label: currentCourier.name,
                  }))}
                />
                <ul className="muted" style={{ margin: 0, paddingLeft: 18 }}>
                  {list.map((item) => (
                    <li key={item.id}>
                      {item.order_number} · {item.customer_name} · {item.city} ·{' '}
                      {item.payment_method === 'cod' && item.payment?.status !== 'paid'
                        ? `collect ${formatPrice(item.total)}`
                        : 'paid'}
                    </li>
                  ))}
                </ul>
                <Button loading={busy} onClick={run} data-testid="bulk-run">
                  Book {list.length} {list.length === 1 ? 'parcel' : 'parcels'}
                </Button>
              </>
            )}
          </>
        )}
        {result && (
          <div className="stack" style={{ gap: 8 }} data-testid="bulk-result">
            <strong>
              {result.done.length} booked
              {result.failed.length ? `, ${result.failed.length} could not be booked` : ''}
            </strong>
            {result.failed.map((item) => (
              <span key={item.id} className="muted">
                {item.order_number}: {item.error}
              </span>
            ))}
          </div>
        )}
        <ErrorMessage message={error} />
      </div>
    </Sheet>
  );
}

// ---- cash on delivery money --------------------------------------------------------------------------------------------------------
function Cash({ onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const confirm = useConfirm();
  const toast = useToast();
  const load = useCallback(
    () =>
      adminApi.couriers
        .cod()
        .then(setData)
        .catch((failure) => setError(failure.message)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (!data) return error ? <ErrorMessage message={error} /> : <TableSkeleton />;
  const pay = async (courier, ids, amount) => {
    if (
      !(await confirm({
        title: 'The courier paid you?',
        text: `Mark ${ids.length} ${ids.length === 1 ? 'parcel' : 'parcels'} (${formatPrice(amount)}) as paid to you. Do this when the money is in your account.`,
        confirmLabel: 'Yes, it is paid',
      }))
    )
      return;
    setBusy(courier);
    try {
      await adminApi.couriers.settle(ids);
      toast('Marked as paid to you');
      await load();
      onChanged();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="cash-tab">
      <ErrorMessage message={error} />
      {data.per.length === 0 ? (
        <Callout tone="ok" title="Nothing owed">
          Couriers owe you no cash right now. When a parcel is delivered, the cash it collected
          shows here until the courier pays you.
        </Callout>
      ) : (
        data.per.map((item) => (
          <div
            key={item.courier}
            className="card row between"
            style={{ gap: 12, flexWrap: 'wrap' }}
            data-testid="cash-courier"
          >
            <div className="stack" style={{ gap: 2 }}>
              <strong>{item.name} owes you</strong>
              <span data-testid="cash-owed">{formatPrice(item.amount)}</span>
              <span className="muted">
                {item.parcels} delivered {item.parcels === 1 ? 'parcel' : 'parcels'}
              </span>
            </div>
            <Button
              size="sm"
              loading={busy === item.courier}
              onClick={() =>
                pay(
                  item.courier,
                  data.items
                    .filter((entry) => entry.courier === item.courier)
                    .map((entry) => entry.id),
                  item.amount,
                )
              }
              data-testid="cash-settle"
            >
              Courier paid me
            </Button>
          </div>
        ))
      )}
      {data.items.length > 0 && (
        <DataTable
          columns={[
            { key: 'order_number', label: 'Order', primary: true },
            { key: 'customer_name', label: 'Customer' },
            { key: 'courier_name', label: 'Courier' },
            { key: 'tracking_number', label: 'Tracking' },
            {
              key: 'delivered_at',
              label: 'Delivered',
              render: (index) => formatDate(index.delivered_at),
            },
            {
              key: 'cod_amount',
              label: 'Cash',
              align: 'right',
              render: (index) => formatPrice(index.cod_amount),
            },
          ]}
          rows={data.items}
          rowTestId="cash-row"
        />
      )}
      <p className="muted" style={{ margin: 0 }} data-testid="cash-settled">
        Already paid to you: {formatPrice(data.settled.amount)} from {data.settled.parcels}{' '}
        {data.settled.parcels === 1 ? 'parcel' : 'parcels'}.
      </p>
    </div>
  );
}

export default withDetails(AdminCouriers);
