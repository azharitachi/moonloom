import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import OrderCard from '../../shared/components/account/OrderCard.jsx';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import { MarkReturnedForm, ReturnRequests } from '../components/ReturnsPanel.jsx';
import TrackingForm from '../components/TrackingForm.jsx';
import CourierPanel from '../components/orders/CourierPanel.jsx';
import PaymentPanel from '../components/orders/PaymentPanel.jsx';
import { PAY_LABEL, SHIP_LABEL } from '../../shared/lib/courier.js';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import StatusBadge from '../../shared/components/ui/StatusBadge.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';
import { formatDate, formatPrice, ORDER_STATUSES } from '../../shared/lib/format.js';
import { slotText } from '../../shared/lib/slots.js';

const BASE_COLUMNS = [
  { key: 'order_number', label: 'Order', primary: true },
  { key: 'customer_name', label: 'Customer' },
  { key: 'created_at', label: 'Placed', render: (object) => formatDate(object.created_at) },
  { key: 'total', label: 'Total', align: 'right', render: (object) => formatPrice(object.total) },
  {
    key: 'status',
    label: 'Status',
    render: (object) => (
      <>
        <StatusBadge status={object.status} pickup={object.fulfilment?.method === 'pickup'} />
        {object.payment &&
          ['unpaid', 'proof_sent', 'proof_rejected'].includes(object.payment.status) && (
            <span
              className={`pill pill-${object.payment.status === 'proof_sent' ? 'info' : 'warn'}`}
              style={{ marginLeft: 6 }}
              data-testid="row-payment"
            >
              {PAY_LABEL[object.payment.status]}
            </span>
          )}
        {(() => {
          const sh = (object.shipments || []).find(
            (shipment) => shipment.status !== 'cancelled' && shipment.rto_state !== 'received',
          );
          return sh ? (
            <span className="pill pill-neutral" style={{ marginLeft: 6 }} data-testid="row-courier">
              {sh.courier_name} · {SHIP_LABEL[sh.status]}
            </span>
          ) : null;
        })()}
        {(object.returns || []).some((currentReturn) => currentReturn.status === 'requested') && (
          <span className="pill pill-warn" style={{ marginLeft: 6 }}>
            Return asked
          </span>
        )}
      </>
    ),
  },
];

const BRANCH_COLUMN = {
  key: 'branch',
  label: 'Branch',
  render: (object) =>
    object.fulfilment ? (
      <>
        {object.fulfilment.branch_name}
        <br />
        <span className="muted">
          {{ pickup: 'Pickup', walkin: 'Counter sale' }[object.fulfilment.method] || 'Delivery'}
        </span>
      </>
    ) : (
      '—'
    ),
};
const SLOT_COLUMN = {
  key: 'slot',
  label: 'Time slot',
  render: (object) => (object.slot ? slotText(object.slot) : '—'),
};
const MEANING = {
  pending: 'New order, not looked at yet. No email is sent for this status.',
  confirmed:
    'You accepted it and are preparing the parcel. The customer is emailed (if emails are on).',
  shipped: 'The parcel is on its way. The customer is emailed (if emails are on).',
  delivered:
    'The customer has received it. The customer is emailed (if emails are on). If something comes back, use “returned”.',
  returned:
    'Everything in this order came back. It is not counted as revenue. Status can no longer be changed.',
  cancelled:
    'Order stopped. Items go back to stock and the customer is emailed (if emails are on).',
};

export default function AdminOrders() {
  const [status, setStatus] = useState('');
  const { branches: branchMode, slots: slotsOn } = useSettings();
  const [branch, setBranch] = useState('');
  const [branchList, setBranchList] = useState([]);
  const [moveTo, setMoveTo] = useState('');
  useEffect(() => {
    if (branchMode)
      adminApi.branches
        .list()
        .then((result) => setBranchList(result.items || []))
        .catch(() => {});
  }, [branchMode]);
  const list = useInfiniteList(
    (page) => adminApi.orders.list({ status, branch: branch || undefined, page, limit: 20 }),
    [status, branch],
  );
  const { items, total, loading, error, reload } = list;
  const [open, setOpen] = useState(null);
  const [problem, setProblem] = useState('');
  const [carriers, setCarriers] = useState([]);
  const [couriers, setCouriers] = useState([]);
  const [customerRto, setCustomerRto] = useState(0);
  const [reasons, setReasons] = useState([]);
  const [form, setForm] = useState(null); // 'ship' | 'edit' | null: the tracking form shown under the order
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const COLUMNS = [
    ...BASE_COLUMNS.slice(0, 2),
    ...(branchMode ? [BRANCH_COLUMN] : []),
    ...(slotsOn ? [SLOT_COLUMN] : []),
    ...BASE_COLUMNS.slice(2),
  ];

  const show = async (row) => {
    setProblem('');
    setForm(null);
    setMoveTo('');
    try {
      const result = await adminApi.orders.get(row.id);
      setOpen(result.order);
      setCustomerRto(result.customer_rto || 0);
    } catch (failure) {
      setProblem(failure.message);
    }
  };
  useEffect(() => {
    adminApi.couriers
      .available()
      .then((result) => setCouriers(result.couriers || []))
      .catch(() => {});
  }, []);
  useEffect(() => {
    adminApi.orders
      .carriers()
      .then((result) => {
        setCarriers(result.carriers);
        setReasons(result.reasons || []);
      })
      .catch(() => {});
  }, []);
  const change = async (next, tracking) => {
    if (next === 'shipped' && tracking === undefined) {
      setForm('ship');
      return;
    } // ask for the courier first
    if (next === 'returned') {
      if (open.status === 'delivered') setForm('return');
      else setProblem('Only a delivered order can be marked as returned.');
      return;
    }
    if (
      next === 'cancelled' &&
      !(await confirm({
        title: `Cancel ${open.order_number}?`,
        text: 'The items go back to stock and the customer is told the order was cancelled.',
        confirmLabel: 'Cancel order',
        cancelLabel: 'Keep order',
        danger: true,
      }))
    )
      return;
    setProblem('');
    try {
      setSaving(true);
      const { order } = await adminApi.orders.setStatus(open.id, next, tracking || undefined);
      setForm(null);
      setOpen({ ...open, ...order, items: open.items });
      toast(`${open.order_number} marked ${next}`);
      reload();
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setSaving(false);
    }
  };
  const act = async (fn) => {
    setProblem('');
    setSaving(true);
    try {
      const result = await fn();
      setOpen({ ...open, ...result.order, items: open.items });
      setForm(null);
      reload();
      return result;
    } catch (failure) {
      setProblem(failure.message);
      throw failure;
    } finally {
      setSaving(false);
    }
  };
  const actT = (fn, message) =>
    act(fn).then((result) => {
      toast(message);
      return result;
    });
  const decideReturn = (rid, body) =>
    act(() => adminApi.orders.decideReturn(rid, body))
      .then(() => toast('Return updated'))
      .catch(() => {});
  const markReturned = (body) =>
    act(() => adminApi.orders.markReturned(open.id, body))
      .then(() => toast('Marked as returned'))
      .catch(() => {});
  const saveTracking = async (tracking, { notify }) => {
    setProblem('');
    setSaving(true);
    try {
      const { order } = await adminApi.orders.setTracking(open.id, tracking, notify && !!tracking);
      setOpen({ ...open, ...order, items: open.items });
      setForm(null);
      toast(tracking ? 'Tracking saved' : 'Tracking removed');
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setSaving(false);
    }
  };

  // Alt + 1…6 on an open order: pending, confirmed, shipped, delivered, cancelled
  const changeRef = useRef(change);
  changeRef.current = change;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      const number = /^Digit([1-9])$/.exec(event.code || '')?.[1];
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !number) return;
      const next = ORDER_STATUSES[Number(number) - 1];
      if (!next) return;
      event.preventDefault();
      if (open.status !== next) changeRef.current(next);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <PageHeader
        title="Orders"
        subtitle="Open an order to see what was bought, where it goes, and to move it along: confirmed → shipped → delivered."
      />
      <Toolbar
        summary={
          !loading || items.length
            ? `${total} ${status || 'total'} order${total === 1 ? '' : 's'}`
            : ''
        }
      >
        <div className="chip-scroll" style={{ margin: 0, padding: 0 }}>
          {['', ...ORDER_STATUSES].map((item) => (
            <Chip key={item} active={status === item} onClick={() => setStatus(item)}>
              {item || 'All orders'}
            </Chip>
          ))}
        </div>
      </Toolbar>
      {branchMode && branchList.length > 0 && (
        <div style={{ maxWidth: 280 }}>
          <Select
            label="Branch"
            value={branch}
            onChange={setBranch}
            options={[
              { value: '', label: 'All branches' },
              ...branchList.map((currentBranch) => ({
                value: currentBranch.id,
                label: currentBranch.name,
              })),
            ]}
          />
        </div>
      )}
      <ErrorMessage message={error || (!open && problem)} />
      {loading && !items.length ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={COLUMNS}
          rows={items}
          onRowClick={show}
          empty={{
            icon: 'box',
            title: status ? `No ${status} orders` : 'No orders yet',
            text: status
              ? 'Try another status above.'
              : 'Orders appear here as soon as customers check out.',
          }}
        />
      )}
      {items.length > 0 && (
        <InfiniteSentinel
          more={list.more}
          loading={loading}
          onMore={list.loadMore}
          endText={`All ${total} orders shown`}
        />
      )}
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        title={open ? `Order ${open.order_number}` : 'Order'}
        variant="drawer"
      >
        {open && (
          <div className="stack" style={{ gap: 16 }}>
            <OrderCard order={open} />
            {open.rx && open.rx.status !== 'approved' && open.status !== 'cancelled' && (
              <Callout tone="warn" title="On hold for a prescription">
                {open.rx.status === 'rejected'
                  ? 'The prescription was rejected. The shopper has been asked to send a new one.'
                  : 'A pharmacist has not approved the prescription yet.'}{' '}
                You can confirm or ship this order once it is approved (you can still cancel it).{' '}
                <Link to="/admin/prescriptions" data-testid="open-rx">
                  Open prescriptions
                </Link>
              </Callout>
            )}
            {open.fulfilment?.method === 'walkin' ? (
              <Callout tone="info" title="Counter sale">
                Sold and paid at the till. To take something back, refund it at the till (Sales,
                then Refund items).
              </Callout>
            ) : (
              <>
                <div className="stack" style={{ gap: 8 }}>
                  <span className="field-label">Move this order to</span>
                  <div className="chip-row">
                    {ORDER_STATUSES.map((orderStatus) => (
                      <Chip
                        key={orderStatus}
                        active={open.status === orderStatus}
                        title={`Alt+${ORDER_STATUSES.indexOf(orderStatus) + 1}`}
                        onClick={() => open.status !== orderStatus && change(orderStatus)}
                      >
                        {orderStatus}
                      </Chip>
                    ))}
                  </div>
                  <Callout tone="info">{MEANING[open.status]}</Callout>
                </div>
                {open.fulfilment &&
                  ['pending', 'confirmed'].includes(open.status) &&
                  branchList.length > 1 && (
                    <div className="card stack" style={{ gap: 10 }}>
                      <strong>Move to another branch</strong>
                      <span className="muted">
                        Use this if the branch cannot fill the order. Stock moves with it and the
                        new branch is emailed.
                      </span>
                      <Select
                        label="Branch"
                        placeholder="Choose a branch…"
                        value={moveTo}
                        onChange={setMoveTo}
                        options={branchList
                          .filter(
                            (currentBranch) =>
                              currentBranch.is_active &&
                              currentBranch.id !== open.fulfilment.branch_id &&
                              (open.fulfilment.method !== 'pickup' || currentBranch.pickup),
                          )
                          .map((currentBranch) => ({
                            value: currentBranch.id,
                            label: currentBranch.name,
                          }))}
                      />
                      <Button
                        size="sm"
                        disabled={!moveTo || saving}
                        loading={saving}
                        onClick={() =>
                          act(() =>
                            adminApi.orders
                              .moveToBranch(open.id, moveTo)
                              .then((result) => ({ order: result.order || {} })),
                          )
                            .then(() => {
                              toast('Order moved');
                              return adminApi.orders
                                .get(open.id)
                                .then((result) => setOpen(result.order));
                            })
                            .catch(() => {})
                        }
                      >
                        Move order
                      </Button>
                    </div>
                  )}
                <PaymentPanel order={open} busy={saving} act={actT} />
                <CourierPanel
                  order={open}
                  couriers={couriers}
                  customerRto={customerRto}
                  busy={saving}
                  act={actT}
                />
                <ReturnRequests order={open} busy={saving} onAct={decideReturn} />
                {form === 'return' && (
                  <div className="card stack" style={{ gap: 10 }}>
                    <strong>Mark {open.order_number} as returned</strong>
                    <MarkReturnedForm
                      order={open}
                      reasons={reasons}
                      saving={saving}
                      onSave={markReturned}
                      onCancel={() => setForm(null)}
                    />
                  </div>
                )}
                {form === 'ship' && (
                  <div className="card stack" style={{ gap: 10 }}>
                    <strong>Ship {open.order_number}</strong>
                    <TrackingForm
                      carriers={carriers}
                      saving={saving}
                      saveLabel="Mark as shipped"
                      onSave={(values) => change('shipped', values)}
                      onSkip={() => change('shipped', null)}
                    />
                  </div>
                )}
                {['shipped', 'delivered'].includes(open.status) && form !== 'ship' && (
                  <div className="card stack" style={{ gap: 10 }}>
                    {form === 'edit' ? (
                      <>
                        <strong>Tracking</strong>
                        <TrackingForm
                          carriers={carriers}
                          initial={open.tracking}
                          saving={saving}
                          askNotify
                          saveLabel="Save tracking"
                          onSave={saveTracking}
                        />
                      </>
                    ) : (
                      <div className="row between">
                        <span className="muted">
                          {open.tracking
                            ? 'Tracking is shown to the customer.'
                            : 'No tracking added yet.'}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => setForm('edit')}>
                          {open.tracking ? 'Edit tracking' : 'Add tracking'}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            <ErrorMessage message={problem} />
          </div>
        )}
      </Sheet>
    </>
  );
}
