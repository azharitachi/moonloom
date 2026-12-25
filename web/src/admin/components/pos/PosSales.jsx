import { useEffect, useState } from 'react';
import { posApi } from '../../api/posApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';
import Receipt from './Receipt.jsx';

export const PAPERS = [
  { value: '58mm', label: '58 mm roll' },
  { value: '80mm', label: '80 mm roll' },
  { value: 'a4', label: 'A4 page' },
];

// A printed slip with a paper-size choice.
export function ReceiptView({ receipt, paper, setPaper }) {
  return (
    <>
      <div className="pos-actions" style={{ marginBottom: 10 }}>
        <Select value={paper} onChange={setPaper} options={PAPERS} compact />
        <Button variant="ghost" onClick={() => window.print()} data-testid="print-receipt">
          Print receipt
        </Button>
      </div>
      <Receipt r={receipt} paper={paper} />
    </>
  );
}

// Recent sales of this shift / this branch, with the receipt and the refund form for the one you open.
export default function PosSales({ open, onClose, me, paper, setPaper, onChanged }) {
  const [scope, setScope] = useState('shift');
  const [query, setQuery] = useState('');
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState(null);
  const [refunding, setRefunding] = useState(false);
  const load = () =>
    posApi
      .sales({ scope, q: query.trim() || undefined, limit: 30 })
      .then(setList)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    if (!open) return undefined;
    setError('');
    const currentSetTimeout = setTimeout(load, 200);
    return () => clearTimeout(currentSetTimeout);
  }, [open, scope, query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) {
      setSel(null);
      setRefunding(false);
    }
  }, [open]);
  const show = async (id) => {
    setError('');
    try {
      setSel((await posApi.saleDetail(id)).receipt);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const refreshed = async (result) => {
    setSel(result);
    setRefunding(false);
    load();
    onChanged?.();
  };

  return (
    <Sheet
      open={open}
      onClose={
        sel
          ? () => {
              setSel(null);
              setRefunding(false);
            }
          : onClose
      }
      variant="drawer"
      title={sel ? `Sale ${sel.order_number}` : 'Sales'}
    >
      <ErrorMessage message={error} />
      {sel ? (
        refunding ? (
          <RefundForm sale={sel} me={me} onDone={refreshed} onCancel={() => setRefunding(false)} />
        ) : (
          <>
            <ReceiptView receipt={sel} paper={paper} setPaper={setPaper} />
            {sel.status !== 'returned' && sel.refunded_total < sel.total && (
              <Button
                style={{ marginTop: 12 }}
                variant="ghost"
                onClick={() => setRefunding(true)}
                data-testid="start-refund"
              >
                Refund items
              </Button>
            )}
            {sel.status === 'returned' && <p className="muted">Fully refunded.</p>}
          </>
        )
      ) : (
        <>
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { value: 'shift', label: 'This shift' },
              { value: 'branch', label: 'Whole branch' },
            ]}
          />
          <Field
            label="Find by receipt number"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {!list ? (
            <TableSkeleton />
          ) : !list.items.length ? (
            <p className="muted">No sales yet.</p>
          ) : (
            list.items.map((item) => (
              <button
                key={item.id}
                className="pos-line sale"
                style={{ width: '100%', textAlign: 'left', background: 'none', border: 0 }}
                onClick={() => show(item.id)}
                data-testid="sale-row"
              >
                <span>
                  <strong>{item.order_number}</strong>
                  <br />
                  <small>
                    {formatDate(item.created_at)} · {item.cashier_name}
                    {item.refunded ? ` · refunded ${formatPrice(item.refunded)}` : ''}
                  </small>
                </span>
                <strong>{formatPrice(item.total)}</strong>
              </button>
            ))
          )}
        </>
      )}
    </Sheet>
  );
}

const REASONS = ['Wrong size', 'Faulty', 'Changed mind', 'Wrong item'];
const METHOD_LABEL = { cash: 'Cash', card: 'Card', wallet: 'Wallet' };

function RefundForm({ sale, me, onDone, onCancel }) {
  const toast = useToast();
  const [qty, setQty] = useState({});
  const methods = [...new Set(sale.payments.map((payment) => payment.method))];
  const [method, setMethod] = useState(methods[0] || 'cash');
  const [reason, setReason] = useState('');
  const [restock, setRestock] = useState(true);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = sale.items.filter((item) => item.qty - item.refunded_qty > 0);
  const picked = open.filter((item) => Number(qty[item.id]) > 0);
  // what was really paid per rupee of goods (after discounts, with any tax added on top; not the till fee)
  const ratio = sale.subtotal > 0 ? (sale.total - (sale.fee || 0)) / sale.subtotal : 1;
  const estimate = picked.reduce(
    (total, item) => total + Math.floor(item.price * Number(qty[item.id]) * ratio),
    0,
  );
  const step = (page, data) =>
    setQty((previousQty) => ({
      ...previousQty,
      [page.id]: Math.max(
        0,
        Math.min(page.qty - page.refunded_qty, (Number(previousQty[page.id]) || 0) + data),
      ),
    }));
  const all = () =>
    setQty(Object.fromEntries(open.map((item) => [item.id, item.qty - item.refunded_qty])));
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const refund = await posApi.refund(sale.id, {
        items: picked.map((item) => ({ orderItemId: item.id, qty: Number(qty[item.id]) })),
        method,
        reason,
        restock,
        managerPin: me.cashier.canRefund ? undefined : pin,
      });
      toast(`Refunded ${formatPrice(refund.refund.amount)}`);
      onDone(refund.receipt);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="row between" style={{ alignItems: 'center', marginBottom: 6 }}>
        <strong>What is coming back?</strong>
        <Button size="sm" variant="ghost" onClick={all}>
          Return everything
        </Button>
      </div>
      {open.map((item) => (
        <div key={item.id} className="pos-line sale" style={{ gridTemplateColumns: '1fr auto' }}>
          <span>
            <strong>{item.name}</strong>
            <br />
            <small className="muted">
              {item.option ? `${item.option} · ` : ''}
              {formatPrice(item.price)} · bought {item.qty}
              {item.refunded_qty ? `, ${item.refunded_qty} already returned` : ''}
            </small>
          </span>
          <span className="pos-qty">
            <button type="button" aria-label="Fewer" onClick={() => step(item, -1)}>
              −
            </button>
            <input
              className="q"
              aria-label={`Quantity of ${item.name}`}
              style={{
                width: 36,
                border: 0,
                background: 'none',
                textAlign: 'center',
                fontWeight: 700,
              }}
              inputMode="numeric"
              value={qty[item.id] ?? 0}
              onChange={(event) =>
                setQty({
                  ...qty,
                  [item.id]: Math.max(
                    0,
                    Math.min(
                      item.qty - item.refunded_qty,
                      Math.floor(Number(event.target.value) || 0),
                    ),
                  ),
                })
              }
              data-testid={`refund-qty-${item.id}`}
            />
            <button type="button" aria-label="More" onClick={() => step(item, 1)}>
              +
            </button>
          </span>
        </div>
      ))}
      <p style={{ fontWeight: 600, marginTop: 14 }}>Give back by</p>
      <div className="pay-methods">
        {methods.map((currentMethod) => (
          <button
            key={currentMethod}
            type="button"
            aria-pressed={method === currentMethod}
            onClick={() => setMethod(currentMethod)}
          >
            {METHOD_LABEL[currentMethod]}
          </button>
        ))}
      </div>
      <p style={{ fontWeight: 600, marginTop: 14 }}>Why?</p>
      <div className="pay-quick" style={{ margin: '0 0 8px' }}>
        {REASONS.map((currentReason) => (
          <button
            key={currentReason}
            type="button"
            className={reason === currentReason ? 'primary' : ''}
            onClick={() => setReason(currentReason)}
          >
            {currentReason}
          </button>
        ))}
      </div>
      <Field
        label="Reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={200}
        data-testid="refund-reason"
      />
      <div className="row between" style={{ margin: '12px 0' }}>
        <span>Put the items back in stock</span>
        <Switch checked={restock} onChange={setRestock} label="Restock" />
      </div>
      {!me.cashier.canRefund && (
        <Field
          label="Manager PIN"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(event) => setPin(event.target.value)}
          hint="You need the manager to approve this refund."
          data-testid="refund-pin"
        />
      )}
      <ErrorMessage message={error} />
      <div className="pay-change" style={{ marginTop: 12 }}>
        <span>Refund about</span>
        <b>{formatPrice(estimate)}</b>
      </div>
      <div className="pos-actions" style={{ marginTop: 12 }}>
        <Button variant="ghost" onClick={onCancel}>
          Back
        </Button>
        <Button
          disabled={!picked.length || reason.trim().length < 2}
          loading={busy}
          onClick={submit}
          data-testid="confirm-refund"
        >
          Refund
        </Button>
      </div>
    </>
  );
}
