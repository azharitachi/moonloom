import { useEffect, useRef, useState } from 'react';
import { stockApi } from '../../api/stockApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import Switch from '../../../shared/components/ui/Switch.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { formatPrice } from '../../../shared/lib/format.js';
import { BEARERS, ItemPicker, LineName, REASONS, expiryDay, optionOf } from './common.jsx';

// ---- receive stock: a delivery arrives (from a supplier, or bought locally) ---------------------------------------------------------
export function ReceiveSheet({ open, onClose, scope, place, onDone, canCost = true }) {
  const [rows, setRows] = useState([]);
  const [head, setHead] = useState({ supplier: '', reference: '', note: '' });
  const [updateCost, setUpdateCost] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setRows([]);
      setHead({ supplier: '', reference: '', note: '' });
      setUpdateCost(false);
      setError('');
    }
  }, [open]);
  const set = (index, patch) =>
    setRows((previousRows) =>
      previousRows.map((item, position) => (position === index ? { ...item, ...patch } : item)),
    );
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const receive = await stockApi.receive({
        ...scope,
        ...head,
        update_cost: updateCost,
        items: rows.map((row) => ({
          variant_id: row.variant_id,
          qty: row.qty,
          unit_cost: row.unit_cost,
          batch_no: row.batch_no,
          expiry_date: row.expiry_date,
        })),
      });
      toast(
        `Received ${receive.receipt.units} unit${receive.receipt.units === 1 ? '' : 's'} (${receive.receipt.number})`,
      );
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Receive stock${place ? ` at ${place}` : ''}`}
      variant="drawer"
    >
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} data-testid="stk-receive">
        <p className="muted" style={{ margin: 0 }}>
          Enter what arrived on the delivery. Stock goes up now and the delivery is kept in the
          history.
        </p>
        <div className="form-grid">
          <Field
            label="Supplier"
            optional
            maxLength={100}
            value={head.supplier}
            onChange={(event) => setHead({ ...head, supplier: event.target.value })}
            example="Acme Dairy"
            hint="Just a name for your records."
            data-testid="stk-supplier"
          />
          <Field
            label="Invoice or reference"
            optional
            maxLength={60}
            value={head.reference}
            onChange={(event) => setHead({ ...head, reference: event.target.value })}
            data-testid="stk-reference"
          />
        </div>
        <ItemPicker
          scope={scope}
          taken={rows.map((row) => row.variant_id)}
          onPick={(value) =>
            setRows((previousRows) => [
              ...previousRows,
              {
                variant_id: value.variant_id,
                name: value.name,
                option: optionOf(value),
                has_expiry: value.has_expiry,
                qty: '',
                unit_cost: value.cost ?? '',
                batch_no: '',
                expiry_date: '',
              },
            ])
          }
        />
        {rows.length === 0 ? (
          <p className="muted">Pick each product that arrived from the list above.</p>
        ) : (
          <ul className="stk-lines">
            {rows.map((row, index) => (
              <li key={row.variant_id} className="stk-line" data-testid="stk-receive-line">
                <div className="stk-line-head">
                  <span className="grow">
                    <b>{row.name}</b>
                    <br />
                    <span className="muted">{row.option || 'Standard'}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setRows(rows.filter((_, position) => position !== index))}
                  >
                    Remove
                  </Button>
                </div>
                <div className="stk-fields">
                  <Field
                    label="Quantity"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    required
                    value={row.qty}
                    onChange={(event) => set(index, { qty: event.target.value })}
                    data-testid="stk-qty"
                  />
                  {canCost && (
                    <Field
                      label="Cost of one"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      prefix="Rs."
                      optional
                      value={row.unit_cost}
                      onChange={(event) => set(index, { unit_cost: event.target.value })}
                      data-testid="stk-cost"
                    />
                  )}
                  {row.has_expiry && (
                    <Field
                      label="Batch number"
                      maxLength={40}
                      optional
                      value={row.batch_no}
                      onChange={(event) => set(index, { batch_no: event.target.value })}
                      data-testid="stk-batchno"
                    />
                  )}
                  {row.has_expiry && (
                    <Field
                      label="Expiry date"
                      type="date"
                      required
                      value={row.expiry_date}
                      onChange={(event) => set(index, { expiry_date: event.target.value })}
                      data-testid="stk-expiry"
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <Field
          label="Note"
          optional
          maxLength={300}
          value={head.note}
          onChange={(event) => setHead({ ...head, note: event.target.value })}
        />
        {canCost && (
          <div className="asec-row">
            <span>
              <b>Update the purchase price</b>
              <small>Use the cost typed above as the product’s purchase price from now on.</small>
            </span>
            <Switch
              label="Update the purchase price"
              checked={updateCost}
              onChange={setUpdateCost}
            />
          </div>
        )}
        <ErrorMessage message={error} />
        <div className="row">
          <Button type="button" variant="ghost" className="grow" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="grow"
            loading={busy}
            disabled={!rows.length}
            data-testid="stk-receive-save"
          >
            Receive {rows.reduce((total, row) => total + (Number(row.qty) || 0), 0) || ''} units
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

// ---- write off: damaged, expired, lost... ---------------------------------------------------------------------------------------------------
// target: { variant_id, name, option, max, batch?: { id, batch_no, expiry_date, qty, status } }
export function WriteOffSheet({ open, onClose, scope, target, canApprove, limit, onDone }) {
  const [item, setItem] = useState({
    qty: '',
    reason: 'damaged',
    bearer: 'store',
    note: '',
    photo_url: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  const file = useRef(null);
  const toast = useToast();
  useEffect(() => {
    if (open) {
      setItem({
        qty: '',
        reason: target?.batch?.status === 'quarantine' ? 'expired' : 'damaged',
        bearer: 'store',
        note: '',
        photo_url: '',
      });
      setError('');
    }
  }, [open, target?.variant_id, target?.batch?.status, target?.batch?.id]);
  const upload = async (event) => {
    const currentFile = event.target.files?.[0];
    if (!currentFile) return;
    setUp(true);
    setError('');
    try {
      setItem((previous) => ({ ...previous, photo_url: '' }));
      const currentUpload = await stockApi.upload(currentFile);
      setItem((previous) => ({ ...previous, photo_url: currentUpload.url }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUp(false);
      if (file.current) file.current.value = '';
    }
  };
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const writeOff = await stockApi.writeOff({
        ...scope,
        variant_id: target.variant_id,
        batch_id: target.batch?.id,
        qty: Number(item.qty),
        reason: item.reason,
        bearer: item.bearer,
        note: item.note,
        photo_url: item.photo_url || undefined,
      });
      toast(
        writeOff.adjustment.status === 'approved'
          ? 'Written off'
          : 'Sent to the owner for approval',
      );
      onDone?.(writeOff.adjustment);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  if (!target) return null;
  const max = target.batch ? target.batch.qty : target.max;
  return (
    <Sheet open={open} onClose={onClose} title="Write off stock" variant="drawer">
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} data-testid="stk-writeoff">
        <div className="card">
          <b>{target.name}</b>
          <br />
          <span className="muted">
            {target.option || 'Standard'}
            {target.batch
              ? ` · batch ${target.batch.batch_no || '—'} · expires ${expiryDay(target.batch.expiry_date)}${target.batch.status === 'quarantine' ? ' (expired)' : ''}`
              : ''}{' '}
            · {max} available
          </span>
        </div>
        <Field
          label="How many?"
          type="number"
          inputMode="numeric"
          min="1"
          max={max}
          required
          value={item.qty}
          onChange={(event) => setItem({ ...item, qty: event.target.value })}
          data-testid="stk-wo-qty"
        />
        <Field label="Why?">
          <Select
            label="Why"
            value={item.reason}
            onChange={(value) => setItem({ ...item, reason: value })}
            options={REASONS}
          />
        </Field>
        <Field
          label="Who bears the loss?"
          hint="Pick the supplier when they will replace it or credit you. This is only recorded, nothing is sent to them."
        >
          <Select
            label="Who bears the loss"
            value={item.bearer}
            onChange={(value) => setItem({ ...item, bearer: value })}
            options={BEARERS}
          />
        </Field>
        <Field
          label="What happened"
          optional={item.reason !== 'other'}
          required={item.reason === 'other'}
          maxLength={300}
          value={item.note}
          onChange={(event) => setItem({ ...item, note: event.target.value })}
          data-testid="stk-wo-note"
        />
        <div className="stack" style={{ gap: 6 }}>
          <b>
            Photo as proof{' '}
            <span className="muted" style={{ fontWeight: 400 }}>
              (optional)
            </span>
          </b>
          {item.photo_url ? (
            <div className="row" style={{ gap: 10 }}>
              <img
                src={item.photo_url}
                alt="Proof"
                style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setItem({ ...item, photo_url: '' })}
              >
                Remove photo
              </Button>
            </div>
          ) : (
            <>
              <input
                ref={file}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={upload}
                data-testid="stk-wo-file"
              />
              <Button
                type="button"
                variant="soft"
                size="sm"
                loading={up}
                onClick={() => file.current?.click()}
              >
                Add a photo
              </Button>
            </>
          )}
        </div>
        {!canApprove && (
          <p className="muted" style={{ margin: 0 }}>
            {limit > 0
              ? `Write-offs worth up to ${formatPrice(limit)} are approved straight away. Bigger ones wait for the owner.`
              : 'The owner approves a write-off before the stock goes down.'}
          </p>
        )}
        <ErrorMessage message={error} />
        <div className="row">
          <Button type="button" variant="ghost" className="grow" onClick={onClose}>
            Cancel
          </Button>
          <Button className="grow" variant="danger" loading={busy} data-testid="stk-wo-save">
            {canApprove ? 'Write off' : 'Submit write-off'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

// ---- count: type what is really on the shelf; differences become signed corrections ------------------------------------------------------------
export function CountSheet({ open, onClose, scope, place, canApprove, autoLimit, onDone }) {
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [counted, setCounted] = useState({}); // key -> text
  const [info, setInfo] = useState({}); // key -> { variant_id, batch_id, name, system }
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const limit = 20;
  useEffect(() => {
    if (open) {
      setCounted({});
      setInfo({});
      setNote('');
      setQuery('');
      setPage(1);
      setError('');
    }
  }, [open]);
  useEffect(() => {
    setPage(1);
  }, [dq]);
  useEffect(() => {
    if (open)
      stockApi
        .stock({ ...scope, q: dq, page, limit })
        .then(setData)
        .catch((failure) => setError(failure.message));
  }, [open, dq, page, scope.loc_type, scope.loc_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (key, meta, value) => {
    setInfo((previousInfo) => ({ ...previousInfo, [key]: meta }));
    setCounted((previousCounted) => {
      const object = { ...previousCounted };
      if (value === '' || String(meta.system) === value) delete object[key];
      else object[key] = value;
      return object;
    });
  };
  const keys = Object.keys(counted);
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      const count = await stockApi.count({
        ...scope,
        note,
        items: keys.map((key) => ({
          variant_id: info[key].variant_id,
          batch_id: info[key].batch_id,
          counted: Number(counted[key]),
        })),
      });
      const parts = [];
      if (count.corrected)
        parts.push(`${count.corrected} difference${count.corrected === 1 ? '' : 's'} corrected`);
      if (count.waiting) parts.push(`${count.waiting} waiting for the owner`);
      toast(parts.length ? parts.join(', ') : 'Counted: everything matched');
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;
  const box = (key, meta, label) => (
    <input
      className="input stk-in"
      type="number"
      min="0"
      step="1"
      inputMode="numeric"
      placeholder={String(meta.system)}
      aria-label={label}
      value={counted[key] ?? ''}
      onChange={(event) => put(key, meta, event.target.value)}
      data-testid="stk-counted"
    />
  );
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Count stock${place ? ` at ${place}` : ''}`}
      variant="drawer"
    >
      <div className="stack" style={{ gap: 12 }} data-testid="stk-count">
        <p className="muted" style={{ margin: 0 }}>
          Type what you really counted. Leave a box empty when you did not count that item. Items
          with an expiry date are counted batch by batch.
        </p>
        {!canApprove && (
          <p className="muted" style={{ margin: 0 }} data-testid="stk-count-rule">
            Finding more than the system says is saved at once.{' '}
            {autoLimit > 0
              ? `Finding fewer is saved at once when the missing items are worth up to ${formatPrice(autoLimit)}; a bigger shortfall waits for the owner, and the stock stays as it is until then.`
              : 'Finding fewer waits for the owner, and the stock stays as it is until then.'}
          </p>
        )}
        <input
          className="input"
          type="search"
          placeholder="Search products or SKU…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search products"
        />
        {!data ? (
          <TableSkeleton />
        ) : !data.items.length ? (
          <p className="muted">No products found.</p>
        ) : (
          <div>
            {data.items.map((item) => (
              <div key={item.variant_id} className="stk-row" style={{ flexWrap: 'wrap' }}>
                <LineName r={item} />
                {item.has_expiry ? (
                  <span className="muted">{item.stock} in total</span>
                ) : (
                  box(
                    item.variant_id,
                    { variant_id: item.variant_id, system: item.stock },
                    `Counted ${item.name}`,
                  )
                )}
                {item.has_expiry &&
                  item.batches
                    .filter((batch) => batch.status === 'active')
                    .map((batch) => (
                      <div key={batch.id} className="stk-batch" style={{ width: '100%' }}>
                        <span>
                          Batch {batch.batch_no || '—'} · expires {expiryDay(batch.expiry_date)}{' '}
                          <span className="muted">(system: {batch.qty})</span>
                        </span>
                        {box(
                          batch.id,
                          { variant_id: item.variant_id, batch_id: batch.id, system: batch.qty },
                          `Counted batch ${batch.batch_no || ''} of ${item.name}`,
                        )}
                      </div>
                    ))}
              </div>
            ))}
          </div>
        )}
        {data && pages > 1 && (
          <div className="row between">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span className="muted">
              Page {page} of {pages}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
        <Field
          label="Note"
          optional
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          example="Monthly count"
        />
        <ErrorMessage message={error} />
        <Button
          loading={busy}
          disabled={!keys.length}
          onClick={submit}
          data-testid="stk-count-save"
        >
          {keys.length
            ? `Save ${keys.length} difference${keys.length === 1 ? '' : 's'}`
            : 'Type a counted number to save'}
        </Button>
      </div>
    </Sheet>
  );
}
