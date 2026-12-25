import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import { ordersApi } from '../../../shared/api/ordersApi.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import HeaderActions from './HeaderActions.jsx';
import ReturnForm from './ReturnForm.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Chip from '../../../shared/components/ui/Chip.jsx';
import {
  EmptyState,
  ErrorMessage,
  TableSkeleton,
} from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import OrderCard from '../../../shared/components/account/OrderCard.jsx';
import OrderProgress from './OrderProgress.jsx';

const FILTERS = [
  ['all', 'All'],
  ['active', 'In progress'],
  ['delivered', 'Delivered'],
  ['cancelled', 'Cancelled'],
  ['returned', 'Returns'],
];
const match = {
  all: () => true,
  active: (db) => ['pending', 'confirmed', 'shipped'].includes(db.status),
  delivered: (object) => object.status === 'delivered',
  cancelled: (object) => object.status === 'cancelled',
  returned: (object) => object.status === 'returned' || (object.returns || []).length > 0,
};

export default function OrdersTab({ onChanged }) {
  const { data, loading, error, reload } = useFetch(() => ordersApi.mine(), []);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [returning, setReturning] = useState(null);
  const [adding, setAdding] = useState(false);
  const [claim, setClaim] = useState({ number: '', phone: '' });
  const [claimBusy, setClaimBusy] = useState(false);
  const [claimError, setClaimError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const cancel = async (ord) => {
    if (
      !(await confirm({
        title: `Cancel order ${ord.order_number}?`,
        text: 'The items go back to stock. This cannot be undone.',
        confirmLabel: 'Cancel order',
        cancelLabel: 'Keep order',
        danger: true,
      }))
    )
      return;
    setBusy(ord.id);
    setProblem('');
    try {
      await accountApi.cancelOrder(ord.id);
      toast('Order cancelled');
      reload();
      onChanged?.();
    } catch (failure) {
      setProblem(failure.message);
    } finally {
      setBusy('');
    }
  };

  const closeAdding = () => {
    setAdding(false);
    setClaimError('');
  };

  // an order placed as a guest: found by its number and the phone used at checkout, then it joins this account
  const addOrder = async (event) => {
    event.preventDefault();
    setClaimError('');
    setClaimBusy(true);
    try {
      await accountApi.claimOrder(claim.number.trim(), claim.phone.trim());
      toast('Order added to your account');
      setClaim({ number: '', phone: '' });
      setAdding(false);
      reload();
      onChanged?.();
    } catch (err) {
      setClaimError(err.message);
    } finally {
      setClaimBusy(false);
    }
  };

  const items = (data?.items || []).filter(match[filter]);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="chip-scroll">
        {FILTERS.map(([value, line]) => (
          <Chip key={value} active={filter === value} onClick={() => setFilter(value)}>
            {line}
          </Chip>
        ))}
      </div>
      <ErrorMessage message={error || problem} />
      <HeaderActions>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Add an order
        </Button>
      </HeaderActions>
      {loading && <TableSkeleton />}
      {data && !items.length && (
        <EmptyState
          icon="box"
          title={filter === 'all' ? 'No orders yet' : 'Nothing here'}
          to="/shop"
          action="Start shopping"
        />
      )}
      {items.map((item) => (
        <div key={item.id} className="stack" style={{ gap: 8 }}>
          <OrderCard order={item} shopper={{ onChanged: reload }} />
          <div className="card stack" style={{ gap: 10, marginTop: -6 }}>
            <OrderProgress status={item.status} />
            {item.status === 'delivered' && item.return_info?.ok && (
              <Button variant="ghost" size="sm" onClick={() => setReturning(item)}>
                Return items
              </Button>
            )}
            {item.status === 'delivered' &&
              !item.return_info?.ok &&
              item.return_info?.reason &&
              !(item.returns || []).length && <p className="muted">{item.return_info.reason}</p>}
            {['pending', 'confirmed'].includes(item.status) && (
              <Button
                variant="ghost"
                size="sm"
                loading={busy === item.id}
                onClick={() => cancel(item)}
              >
                Cancel this order
              </Button>
            )}
          </div>
        </div>
      ))}
      <Sheet
        open={adding}
        onClose={closeAdding}
        title="Add an order"
        variant="drawer"
        footer={
          <>
            <Button type="button" variant="ghost" onClick={closeAdding}>
              Cancel
            </Button>
            <Button type="submit" form="claim-form" loading={claimBusy}>
              Add order
            </Button>
          </>
        }
      >
        <form id="claim-form" className="stack" onSubmit={addOrder}>
          <p className="muted">
            Placed an order as a guest? Add it here to see it with your account. Use the order
            number from your confirmation and the phone number you gave at checkout.
          </p>
          <Field
            label="Order number"
            placeholder="ML-261123-1234"
            value={claim.number}
            onChange={(event) => setClaim({ ...claim, number: event.target.value })}
            autoComplete="off"
            required
          />
          <Field
            label="Phone used at checkout"
            phone
            value={claim.phone}
            onChange={(event) => setClaim({ ...claim, phone: event.target.value })}
            required
          />
          <ErrorMessage message={claimError} />
        </form>
      </Sheet>
      <Sheet
        open={!!returning}
        onClose={() => setReturning(null)}
        title="Return items"
        variant="drawer"
      >
        {returning && (
          <ReturnForm
            order={returning}
            reasons={data.reasons}
            onDone={() => {
              setReturning(null);
              toast('Return request sent');
              reload();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}
