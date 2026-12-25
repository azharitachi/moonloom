import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { branchApi } from '../api/branchApi.js';
import OrderCard from '../../shared/components/account/OrderCard.jsx';
import StockWorkspace from '../components/stock/StockWorkspace.jsx';
import StaffShell from '../components/StaffShell.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import BranchStock from '../components/branches/BranchStock.jsx';
import DataTable from '../components/DataTable.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import CourierPanel from '../components/orders/CourierPanel.jsx';
import TrackingForm from '../components/TrackingForm.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Chip from '../../shared/components/ui/Chip.jsx';
import { ErrorMessage, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import InfiniteSentinel from '../../shared/components/ui/InfiniteSentinel.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import StatusBadge from '../../shared/components/ui/StatusBadge.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useInfiniteList } from '../../shared/hooks/useInfiniteList.js';
import { formatDate, formatPrice } from '../../shared/lib/format.js';
import { staffRedirect } from '../../shared/lib/roleHome.js';

const STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const NEXT = {
  delivery: {
    pending: ['confirmed', 'Confirm order'],
    confirmed: ['shipped', 'Hand to courier'],
    shipped: ['delivered', 'Mark delivered'],
  },
  pickup: {
    pending: ['confirmed', 'Confirm order'],
    confirmed: ['shipped', 'Ready for pickup'],
    shipped: ['delivered', 'Collected'],
  },
};
const WORD = (open, text) =>
  (open.fulfilment?.method === 'pickup' &&
    { shipped: 'ready for pickup', delivered: 'collected' }[text]) ||
  text;

const COLUMNS = [
  { key: 'order_number', label: 'Order', primary: true },
  { key: 'customer_name', label: 'Customer' },
  {
    key: 'how',
    label: 'Type',
    render: (object) => (object.fulfilment?.method === 'pickup' ? 'Pickup' : 'Delivery'),
  },
  { key: 'created_at', label: 'Placed', render: (object) => formatDate(object.created_at) },
  { key: 'total', label: 'Total', align: 'right', render: (object) => formatPrice(object.total) },
  {
    key: 'status',
    label: 'Status',
    render: (object) => (
      <StatusBadge status={object.status} pickup={object.fulfilment?.method === 'pickup'} />
    ),
  },
];

// The screen branch staff see: this branch's orders and this branch's stock. Nothing else.
// It uses the same frame as the owner's admin (sidebar, top bar, page heading), with only the branch's own sections.
export default function BranchApp() {
  const { user, loading } = useAuth();
  const { stock } = useSettings();
  const [me, setMe] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useTabParam(['orders', 'stock']);
  useEffect(() => {
    if (user?.role === 'branch')
      branchApi
        .me()
        .then(setMe)
        .catch((failure) => setError(failure.message));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const orders = useMemo(
    () => [
      {
        value: 'orders',
        label: 'Orders',
        icon: 'box',
        first: true,
        subtitle: 'Orders for your branch: confirm them, hand them over and track them.',
        render: () => <Orders carriers={me?.carriers || []} />,
      },
    ],
    [me],
  );
  if (loading) return <TableSkeleton />;
  const away = staffRedirect(user, 'branch', '/branch');
  if (away) return <Navigate to={away} replace />;
  if (!me)
    return (
      <div className="admin-main" style={{ padding: 16 }}>
        <ErrorMessage message={error} />
        {!error && <TableSkeleton />}
      </div>
    );
  // with stock tracking, the branch receives, counts and writes off here (and asks its warehouse): the full stock workspace, with the orders as its first section
  if (stock)
    return <StockWorkspace shell={{ kind: 'Branch', place: me.branch?.name }} extraTabs={orders} />;
  return (
    <StaffShell
      place={me.branch?.name}
      kind="Branch"
      tab={tab}
      onTab={setTab}
      tabs={[
        { value: 'orders', label: 'Orders', icon: 'box' },
        { value: 'stock', label: 'Stock', icon: 'store' },
      ]}
      subtitle={
        tab === 'orders'
          ? 'Orders for your branch: confirm them, hand them over and track them.'
          : 'What your branch holds. Change a number after a count.'
      }
    >
      {tab === 'orders' ? (
        <Orders carriers={me.carriers || []} />
      ) : (
        <BranchStock
          branch={me.branch}
          api={{ stock: branchApi.stock, saveStock: branchApi.saveStock }}
        />
      )}
    </StaffShell>
  );
}

function Orders({ carriers }) {
  const [status, setStatus] = useState('');
  const list = useInfiniteList((page) => branchApi.orders({ status, page, limit: 20 }), [status]);
  const { items, total, loading, error, reload } = list;
  const [open, setOpen] = useState(null);
  const [ship, setShip] = useState(false);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [couriers, setCouriers] = useState([]);
  const toast = useToast();
  const confirm = useConfirm();

  useEffect(() => {
    branchApi
      .couriers()
      .then((result) => setCouriers(result.couriers || []))
      .catch(() => {});
  }, []);
  const show = async (row) => {
    setProblem('');
    setShip(false);
    try {
      setOpen((await branchApi.order(row.id)).order);
    } catch (failure) {
      setProblem(failure.message);
    }
  };
  const change = async (next, tracking) => {
    const pickup = open.fulfilment?.method === 'pickup';
    if (next === 'shipped' && !pickup && tracking === undefined) {
      setShip(true);
      return;
    }
    if (
      next === 'cancelled' &&
      !(await confirm({
        title: `Cancel ${open.order_number}?`,
        text: 'The items go back to this branch’s stock and the customer is told.',
        confirmLabel: 'Cancel order',
        cancelLabel: 'Keep order',
        danger: true,
      }))
    )
      return;
    setSaving(true);
    setProblem('');
    try {
      const { order } = await branchApi.setStatus(open.id, next, tracking || undefined);
      setOpen({ ...open, ...order, items: open.items, fulfilment: open.fulfilment });
      setShip(false);
      toast(`${open.order_number} marked ${WORD(open, next)}`);
      reload();
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setSaving(false);
    }
  };
  // Courier booking, the same as the owner's: runs one call, shows the order as it is after, tells the person what happened.
  const act = async (fn, message) => {
    setSaving(true);
    setProblem('');
    try {
      await fn();
      setOpen((await branchApi.order(open.id)).order);
      if (message) toast(message);
      reload();
    } catch (failure) {
      setProblem(failure.message);
      throw failure;
    } finally {
      setSaving(false);
    }
  };
  const courierApi = {
    ship: (id, value) => branchApi.ship(id, value),
    cancel: (id) => branchApi.cancelShipment(id),
    advance: (id, text) => branchApi.advanceShipment(id, text),
    receiveReturn: (id) => branchApi.receiveReturn(id),
  };
  const delivery = !!open && open.fulfilment?.method !== 'pickup';
  const booked = (open?.shipments || []).some(
    (shipment) => shipment.status !== 'cancelled' && shipment.rto_state !== 'received',
  );
  // with couriers set up, booking replaces "Hand to courier" and the typed tracking number
  const viaCourier = delivery && (couriers.length > 0 || booked);
  const step =
    open && NEXT[open.fulfilment?.method === 'pickup' ? 'pickup' : 'delivery'][open.status];
  const showStep =
    step &&
    !ship &&
    !(
      viaCourier &&
      ['confirmed', 'shipped'].includes(open.status) &&
      (booked || open.status === 'confirmed')
    );

  return (
    <>
      <div className="chip-scroll" style={{ margin: '0 0 10px', padding: 0 }}>
        {['', ...STATUSES].map((item) => (
          <Chip key={item} active={status === item} onClick={() => setStatus(item)}>
            {item || 'All orders'}
          </Chip>
        ))}
      </div>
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
            text: 'Orders for your branch appear here as soon as customers place them.',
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
            {open.fulfilment?.method === 'pickup' && (
              <Callout tone="info">
                Pickup order. The customer pays{' '}
                {{ cod: 'at the counter', jazzcash: 'online (JazzCash)' }[open.payment_method] ||
                  'by bank transfer'}
                . Phone: {open.phone}
              </Callout>
            )}
            {showStep && (
              <div className="row">
                <Button className="grow" loading={saving} onClick={() => change(step[0])}>
                  {step[1]}
                </Button>
                {['pending', 'confirmed'].includes(open.status) && (
                  <Button variant="danger" onClick={() => change('cancelled')}>
                    Cancel order
                  </Button>
                )}
              </div>
            )}
            {viaCourier &&
              ['pending', 'confirmed', 'shipped'].includes(open.status) &&
              open.status !== 'pending' && (
                <>
                  {['bank_transfer', 'jazzcash'].includes(open.payment_method) &&
                    open.payment?.status !== 'paid' && (
                      <Callout tone="warn">
                        The payment is not confirmed yet. Once it shows as paid, you can send it.
                      </Callout>
                    )}
                  <CourierPanel
                    order={open}
                    couriers={couriers}
                    customerRto={0}
                    busy={saving}
                    act={act}
                    api={courierApi}
                  />
                </>
              )}
            {viaCourier &&
              ['delivered', 'cancelled'].includes(open.status) &&
              (open.shipments || []).length > 0 && (
                <CourierPanel
                  order={open}
                  couriers={[]}
                  customerRto={0}
                  busy={saving}
                  act={act}
                  api={courierApi}
                />
              )}
            {ship && (
              <div className="card stack" style={{ gap: 10 }}>
                <strong>Hand over {open.order_number}</strong>
                <TrackingForm
                  carriers={carriers}
                  saving={saving}
                  saveLabel="Mark as shipped"
                  onSave={(values) => change('shipped', values)}
                  onSkip={() => change('shipped', null)}
                />
              </div>
            )}
            {!step && (
              <Callout tone="ok">
                This order is {WORD(open, open.status)}. Nothing more to do.
              </Callout>
            )}
            <ErrorMessage message={problem} />
          </div>
        )}
      </Sheet>
    </>
  );
}
