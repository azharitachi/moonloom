import { useEffect, useState } from 'react';
import { stockApi } from '../../api/stockApi.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../../shared/components/ui/Confirm.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Pagination from '../../../shared/components/ui/Pagination.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { ItemPicker, STATUS_TONE, STATUS_WORD, day, expiryDay, optionOf } from './common.jsx';

const placeLabel = (place) => `${place.name}${place.type === 'warehouse' ? ' (warehouse)' : ''}`;

// ---- ask a warehouse for stock, or send stock from a warehouse -----------------------------------------------------------------------------------
function TransferSheet({ open, onClose, ctx, prefill, onDone }) {
  const { role, loc, locations } = ctx;
  const warehouses = locations.filter(
    (location) => location.type === 'warehouse' && location.active,
  );
  const targets = locations.filter((location) => location.active);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const key = (place) => `${place.type}:${place.id}`;
  const central = warehouses.find((warehous) => warehous.central) || warehouses[0];
  useEffect(() => {
    if (!open) return;
    setError('');
    setNote('');
    setRows(
      (prefill?.items || []).map((item) => ({
        variant_id: item.variant_id,
        name: item.name,
        option: optionOf(item),
        qty: String(item.suggested ?? item.qty ?? ''),
        hint: item.source_stock != null ? `${item.source_stock} at the warehouse` : '',
      })),
    );
    setFrom(
      role === 'warehouse' ? `warehouse:${loc.id}` : prefill?.from || (central ? key(central) : ''),
    );
    setTo(role === 'branch' ? `branch:${loc.id}` : prefill?.to || '');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const split = (currentFrom) => {
    const [text, ...result] = String(currentFrom).split(':');
    return { type: text, id: result.join(':') };
  };
  const set = (index, qty) =>
    setRows((previousRows) =>
      previousRows.map((item, position) => (position === index ? { ...item, qty } : item)),
    );
  // What the warehouse holds right now, shown beside every line, so a request is not made blind.
  const [have, setHave] = useState({});
  const ids = rows.map((row) => row.variant_id).join(',');
  useEffect(() => {
    const parts = split(from);
    if (!open || parts.type !== 'warehouse' || !ids) {
      setHave({});
      return;
    }
    let live = true;
    stockApi
      .availability(parts.id, ids.split(','))
      .then((result) => live && setHave(result.items || {}))
      .catch(() => live && setHave({}));
    return () => {
      live = false;
    };
  }, [open, from, ids]);
  const title =
    role === 'branch' ? 'Request stock' : role === 'warehouse' ? 'Send stock' : 'New transfer';
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const parts = split(from);
      const currentParts = split(to);
      const transfer = await stockApi.createTransfer({
        from_type: parts.type,
        from_id: parts.id,
        to_type: currentParts.type,
        to_id: currentParts.id,
        note,
        items: rows.map((row) => ({ variant_id: row.variant_id, qty: Number(row.qty) })),
      });
      toast(
        `${transfer.transfer.number} ${transfer.transfer.status === 'requested' ? 'requested' : 'ready to send'}`,
      );
      onDone?.(transfer.transfer);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={title} variant="drawer">
      <form className="stack" style={{ gap: 14 }} onSubmit={submit} data-testid="stk-transfer-form">
        {role !== 'warehouse' && (
          <Field label={role === 'branch' ? 'Ask which warehouse?' : 'From'}>
            <Select
              label="From"
              value={from}
              onChange={setFrom}
              placeholder="Choose a warehouse"
              options={warehouses.map((warehous) => ({
                value: key(warehous),
                label: placeLabel(warehous),
              }))}
            />
          </Field>
        )}
        {role !== 'branch' && (
          <Field label={role === 'warehouse' ? 'Send to' : 'To'}>
            <Select
              label="To"
              value={to}
              onChange={setTo}
              placeholder="Choose where it goes"
              options={targets
                .filter((target) => key(target) !== from)
                .map((target) => ({ value: key(target), label: placeLabel(target) }))}
            />
          </Field>
        )}
        {role === 'branch' && (
          <p className="muted" style={{ margin: 0 }}>
            Nothing moves until the warehouse approves. They may approve less than you ask for.
          </p>
        )}
        <ItemPicker
          scope={{ loc_type: split(from).type, loc_id: split(from).id }}
          source={split(from).type === 'warehouse' ? split(from).id : ''}
          taken={rows.map((row) => row.variant_id)}
          onPick={(value) =>
            setRows((previousRows) => [
              ...previousRows,
              {
                variant_id: value.variant_id,
                name: value.name,
                option: optionOf(value),
                qty: '',
                hint: '',
              },
            ])
          }
        />
        {rows.length === 0 ? (
          <p className="muted">Pick the items from the list above.</p>
        ) : (
          <ul className="stk-lines">
            {rows.map((row, index) => (
              <li key={row.variant_id} className="stk-line" data-testid="stk-transfer-line">
                <div className="stk-line-head">
                  <span className="grow">
                    <b>{row.name}</b>
                    <br />
                    <span className="muted">
                      {row.option || 'Standard'}
                      {row.hint ? ` · ${row.hint}` : ''}
                    </span>
                    {have[row.variant_id] && (
                      <>
                        <br />
                        <Badge
                          tone={
                            have[row.variant_id].sellable <= 0
                              ? 'danger'
                              : Number(row.qty) > have[row.variant_id].sellable
                                ? 'warn'
                                : 'ok'
                          }
                        >
                          {have[row.variant_id].sellable <= 0
                            ? 'None in stock at the warehouse'
                            : `${have[row.variant_id].sellable} available at the warehouse`}
                        </Badge>
                        {Number(row.qty) > have[row.variant_id].sellable &&
                          have[row.variant_id].sellable > 0 && (
                            <span className="muted"> · they may send less</span>
                          )}
                      </>
                    )}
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
                <Field
                  label="How many"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  required
                  value={row.qty}
                  onChange={(event) => set(index, event.target.value)}
                  data-testid="stk-tqty"
                />
              </li>
            ))}
          </ul>
        )}
        <Field
          label="Note"
          optional
          maxLength={300}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <ErrorMessage message={error} />
        <div className="row">
          <Button type="button" variant="ghost" className="grow" onClick={onClose}>
            Cancel
          </Button>
          <Button
            className="grow"
            loading={busy}
            disabled={!rows.length || !from || !to}
            data-testid="stk-transfer-save"
          >
            {role === 'branch' ? 'Send request' : 'Create transfer'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

// ---- one transfer: what was asked, approved, sent, received; and the next step for whoever may take it -------------------------------------------
function TransferDetail({ id, onClose, onChanged }) {
  const [text, setText] = useState(null);
  const [qty, setQty] = useState({});
  const [note, setNote] = useState('');
  const [reject, setReject] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const load = () =>
    stockApi
      .transfer(id)
      .then(({ transfer }) => {
        setText(transfer);
        setQty(
          Object.fromEntries(
            transfer.items.map((item) => [
              item.variant_id,
              String(
                transfer.status === 'requested'
                  ? Math.min(
                      Number(item.qty_requested),
                      Number(item.available ?? item.qty_requested),
                    )
                  : transfer.status === 'approved'
                    ? Math.min(Number(item.qty_approved), Number(item.on_hand ?? item.qty_approved))
                    : transfer.status === 'dispatched'
                      ? item.qty_sent
                      : '',
              ),
            ]),
          ),
        );
      })
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    setText(null);
    setError('');
    setReject(false);
    setNote('');
    if (id) load();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (action, body, done) => {
    setBusy(true);
    setError('');
    try {
      const transferAction = await stockApi.transferAction(id, action, body);
      setText(transferAction.transfer);
      toast(done);
      onChanged?.();
      setReject(false);
      await load();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (
      !(await confirm({
        title: `Cancel ${text.number}?`,
        text: 'Nothing has moved yet, so no stock changes.',
        confirmLabel: 'Cancel request',
        cancelLabel: 'Keep it',
        danger: true,
      }))
    )
      return;
    act('cancel', {}, 'Cancelled');
  };
  const shortage =
    text && text.status === 'dispatched'
      ? text.items.reduce(
          (total, item) =>
            total + Math.max(0, Number(item.qty_sent) - (Number(qty[item.variant_id]) || 0)),
          0,
        )
      : 0;
  // Giving less than was asked (or approved) must be explained: the branch sees the reason.
  const lessThan = (field) =>
    text
      ? text.items.some((item) => (Number(qty[item.variant_id]) || 0) < Number(item[field]))
      : false;
  const cantCover = text
    ? text.items.filter(
        (item) => item.available != null && Number(item.available) < Number(item.qty_requested),
      )
    : [];
  return (
    <Sheet
      open={!!id}
      onClose={onClose}
      title={text ? `Transfer ${text.number}` : 'Transfer'}
      variant="drawer"
    >
      {!text ? (
        error ? (
          <ErrorMessage message={error} />
        ) : (
          <TableSkeleton />
        )
      ) : (
        <div className="stack" style={{ gap: 14 }} data-testid="stk-transfer-detail">
          <div className="row between" style={{ alignItems: 'center' }}>
            <span>
              <b>{text.from_name}</b> → <b>{text.to_name}</b>
              <br />
              <span className="muted">
                Asked by {text.requested_name || '—'} on {day(text.created_at)}
              </span>
            </span>
            <Badge tone={STATUS_TONE[text.status]}>{STATUS_WORD[text.status]}</Badge>
          </div>
          {text.note && <Callout tone="info">{text.note}</Callout>}
          {text.short_reason && (
            <Callout tone="warn" data-testid="stk-short-reason">
              <b>Less than asked:</b> {text.short_reason}
            </Callout>
          )}
          <table className="stk-table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="r">Asked</th>
                {['requested', 'approved'].includes(text.status) && <th className="r">In stock</th>}
                <th className="r">Approved</th>
                <th className="r">Sent</th>
                <th className="r">Received</th>
              </tr>
            </thead>
            <tbody>
              {text.items.map((item) => (
                <tr key={item.variant_id}>
                  <td>
                    <b>{item.name}</b>
                    <br />
                    <span className="muted">{optionOf(item) || 'Standard'}</span>
                    {item.batches.length > 0 && (
                      <>
                        <br />
                        <span className="muted">
                          {item.batches
                            .map(
                              (batch) =>
                                `${batch.batch_no || 'batch'} (${expiryDay(batch.expiry_date)}) × ${batch.qty}`,
                            )
                            .join(', ')}
                        </span>
                      </>
                    )}
                  </td>
                  <td className="r">{item.qty_requested}</td>
                  {['requested', 'approved'].includes(text.status) && (
                    <td
                      className={`r${Number(item.available) < Number(item.qty_requested) ? ' stk-short' : ''}`}
                      data-testid="stk-available"
                    >
                      {item.available ?? '—'}
                    </td>
                  )}
                  <td className="r">{item.qty_approved ?? '—'}</td>
                  <td className="r">{item.qty_sent ?? '—'}</td>
                  <td
                    className={`r${text.status === 'received' && item.qty_sent != null && Number(item.qty_received) < Number(item.qty_sent) ? ' stk-short' : ''}`}
                  >
                    {item.qty_received ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {text.status === 'requested' && text.mine.send && !reject && (
            <div className="card stack" style={{ gap: 10 }}>
              <b>Approve this request</b>
              {cantCover.length > 0 ? (
                <Callout tone="warn" data-testid="stk-cant-cover">
                  {cantCover.length === 1 ? 'One item is' : `${cantCover.length} items are`} asked
                  for in a bigger number than you have. The numbers below are already lowered to
                  what you can send.
                </Callout>
              ) : (
                <span className="muted">
                  Everything asked for is in stock. Change a number to give less; set it to 0 to
                  leave an item out.
                </span>
              )}
              {text.items.map((item) => (
                <Field
                  key={item.variant_id}
                  label={`${item.name}${optionOf(item) ? ` · ${optionOf(item)}` : ''} (asked ${item.qty_requested}, ${item.available} in stock)`}
                  type="number"
                  min="0"
                  max={Math.min(Number(item.qty_requested), Number(item.available))}
                  inputMode="numeric"
                  value={qty[item.variant_id] ?? ''}
                  onChange={(event) => setQty({ ...qty, [item.variant_id]: event.target.value })}
                  data-testid="stk-approve-qty"
                />
              ))}
              {lessThan('qty_requested') && (
                <Field
                  label="Why are you sending less?"
                  required
                  maxLength={300}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  example="Only 40 left, the next delivery is on Monday"
                  data-testid="stk-short-note"
                />
              )}
              <div className="row">
                <Button
                  variant="ghost"
                  className="grow"
                  onClick={() => setReject(true)}
                  data-testid="stk-reject-open"
                >
                  Reject…
                </Button>
                <Button
                  className="grow"
                  loading={busy}
                  disabled={lessThan('qty_requested') && note.trim().length < 3}
                  onClick={() =>
                    act(
                      'approve',
                      {
                        note,
                        items: text.items.map((item) => ({
                          variant_id: item.variant_id,
                          qty: Number(qty[item.variant_id]) || 0,
                        })),
                      },
                      'Approved',
                    )
                  }
                  data-testid="stk-approve"
                >
                  Approve
                </Button>
              </div>
            </div>
          )}
          {reject && (
            <div className="card stack" style={{ gap: 10 }}>
              <Field
                label="Why is it refused?"
                required
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                data-testid="stk-reject-note"
              />
              <div className="row">
                <Button variant="ghost" className="grow" onClick={() => setReject(false)}>
                  Back
                </Button>
                <Button
                  variant="danger"
                  className="grow"
                  loading={busy}
                  disabled={!note.trim()}
                  onClick={() => act('reject', { note }, 'Rejected')}
                  data-testid="stk-reject"
                >
                  Reject request
                </Button>
              </div>
            </div>
          )}
          {text.status === 'approved' && text.mine.send && (
            <div className="card stack" style={{ gap: 10 }}>
              <b>Send it</b>
              {text.items.some((item) => Number(item.on_hand) < Number(item.qty_approved)) ? (
                <Callout tone="warn">
                  The shelf now holds less than was approved. Send what you have and say why.
                </Callout>
              ) : (
                <span className="muted">
                  Stock leaves {text.from_name} when you mark it as sent.
                </span>
              )}
              {text.items
                .filter((item) => Number(item.qty_approved) > 0)
                .map((item) => (
                  <Field
                    key={item.variant_id}
                    label={`${item.name}${optionOf(item) ? ` · ${optionOf(item)}` : ''} (approved ${item.qty_approved}, ${item.on_hand} on the shelf)`}
                    type="number"
                    min="0"
                    max={Math.min(Number(item.qty_approved), Number(item.on_hand))}
                    inputMode="numeric"
                    value={qty[item.variant_id] ?? ''}
                    onChange={(event) => setQty({ ...qty, [item.variant_id]: event.target.value })}
                    data-testid="stk-send-qty"
                  />
                ))}
              {lessThan('qty_approved') && (
                <Field
                  label="Why are you sending less than approved?"
                  required
                  maxLength={300}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  data-testid="stk-send-short-note"
                />
              )}
              <Button
                loading={busy}
                disabled={lessThan('qty_approved') && note.trim().length < 3}
                onClick={() =>
                  act(
                    'dispatch',
                    {
                      note,
                      items: text.items
                        .filter((item) => Number(item.qty_approved) > 0)
                        .map((item) => ({
                          variant_id: item.variant_id,
                          qty: Number(qty[item.variant_id]) || 0,
                        })),
                    },
                    'Sent: the stock has left',
                  )
                }
                data-testid="stk-dispatch"
              >
                Mark as sent
              </Button>
            </div>
          )}
          {text.status === 'dispatched' && text.mine.receive && (
            <div className="card stack" style={{ gap: 10 }}>
              <b>Check what arrived</b>
              <span className="muted">
                Change a number if less arrived. The difference is recorded as missing.
              </span>
              {text.items
                .filter((item) => Number(item.qty_sent) > 0)
                .map((item) => (
                  <Field
                    key={item.variant_id}
                    label={`${item.name}${optionOf(item) ? ` · ${optionOf(item)}` : ''} (sent ${item.qty_sent})`}
                    type="number"
                    min="0"
                    max={item.qty_sent}
                    inputMode="numeric"
                    value={qty[item.variant_id] ?? ''}
                    onChange={(event) => setQty({ ...qty, [item.variant_id]: event.target.value })}
                    data-testid="stk-recv-qty"
                  />
                ))}
              {shortage > 0 && (
                <Callout tone="warn">
                  {shortage} unit{shortage === 1 ? '' : 's'} will be recorded as missing.
                </Callout>
              )}
              <Field
                label="Note"
                optional
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                example="One box was wet"
              />
              <Button
                loading={busy}
                onClick={() =>
                  act(
                    'receive',
                    {
                      note,
                      items: text.items
                        .filter((item) => Number(item.qty_sent) > 0)
                        .map((item) => ({
                          variant_id: item.variant_id,
                          qty: Number(qty[item.variant_id]) || 0,
                        })),
                    },
                    'Received',
                  )
                }
                data-testid="stk-receive-transfer"
              >
                Confirm received
              </Button>
            </div>
          )}
          {['requested', 'approved'].includes(text.status) && (
            <Button variant="ghost" onClick={cancel} data-testid="stk-cancel">
              Cancel this request
            </Button>
          )}
          <div>
            <b>History</b>
            <ul className="stk-events">
              {text.events.map((failure, index) => (
                <li key={index}>
                  <span className="muted">{day(failure.at)}</span> ·{' '}
                  <b>{STATUS_WORD[failure.status] || failure.status}</b> by {failure.by_name || '—'}
                  {failure.note ? <> — {failure.note}</> : null}
                </li>
              ))}
            </ul>
          </div>
          <ErrorMessage message={error} />
        </div>
      )}
    </Sheet>
  );
}

// ---- the list ---------------------------------------------------------------------------------------------------------------------------------------------------------
export function TransfersTab({ ctx }) {
  const { role, scope, reloadKey, bump } = ctx;
  const [status, setStatus] = useState('open');
  const [dir, setDir] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { prefill }
  const [sug, setSug] = useState(null);
  const limit = 20;
  useEffect(() => {
    setPage(1);
  }, [status, dir, scope.loc_id]);
  useEffect(() => {
    stockApi
      .transfers({ ...scope, status, direction: dir, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [status, dir, page, scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (role === 'admin' && !scope.loc_id) {
      setSug(null);
      return;
    }
    stockApi
      .suggestions(scope)
      .then(setSug)
      .catch(() => setSug(null));
  }, [scope.loc_type, scope.loc_id, reloadKey, role]); // eslint-disable-line react-hooks/exhaustive-deps
  const targetPlace =
    role === 'admin' && scope.loc_id ? `${scope.loc_type}:${scope.loc_id}` : undefined;
  const mayAsk =
    role === 'branch' ||
    (role === 'admin' && scope.loc_type === 'branch') ||
    (role === 'warehouse' && sug?.source && sug.source.id !== ctx.loc?.id);
  const cols = [
    { key: 'number', label: 'Transfer', primary: true, render: (result) => <b>{result.number}</b> },
    {
      key: 'route',
      label: 'From → to',
      render: (result) => `${result.from_name || '—'} → ${result.to_name || '—'}`,
    },
    {
      key: 'units',
      label: 'Units',
      align: 'right',
      render: (response) =>
        response.status === 'received'
          ? `${response.units_received} of ${response.units_sent}`
          : response.status === 'dispatched'
            ? response.units_sent
            : response.units_requested,
    },
    {
      key: 'status',
      label: 'Status',
      render: (response) => (
        <Badge tone={STATUS_TONE[response.status]}>{STATUS_WORD[response.status]}</Badge>
      ),
    },
    { key: 'updated_at', label: 'Updated', render: (result) => day(result.updated_at) },
  ];
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="stk-transfers">
      <div className="stk-bar">
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: 'Open', testid: 'stk-tf-open' },
            { value: '', label: 'All', testid: 'stk-tf-all' },
            { value: 'received', label: 'Received', testid: 'stk-tf-received' },
            { value: 'rejected', label: 'Rejected', testid: 'stk-tf-rejected' },
          ]}
        />
        {role !== 'admin' && (
          <Segmented
            value={dir}
            onChange={setDir}
            options={[
              { value: '', label: 'Both ways' },
              { value: 'in', label: 'Coming to me' },
              { value: 'out', label: 'Going out' },
            ]}
          />
        )}
        {(mayAsk || role === 'warehouse' || role === 'admin') && (
          <Button size="sm" onClick={() => setForm({})} data-testid="stk-new-transfer">
            {role === 'branch'
              ? 'Request stock'
              : role === 'warehouse'
                ? 'Send stock'
                : 'New transfer'}
          </Button>
        )}
      </div>
      {sug?.items?.length > 0 && (
        <Callout
          tone="warn"
          title={`${sug.items.length} item${sug.items.length === 1 ? ' is' : 's are'} below the minimum`}
        >
          <div className="stack" style={{ gap: 8 }}>
            <span>
              {sug.items
                .slice(0, 3)
                .map((item) => item.name)
                .join(', ')}
              {sug.items.length > 3 ? '…' : ''}. Nothing is requested for you: look at the numbers
              and send the request yourself.
            </span>
            <div>
              <Button
                size="sm"
                onClick={() =>
                  setForm({
                    prefill: {
                      items: sug.items,
                      from: sug.source ? `warehouse:${sug.source.id}` : undefined,
                      to: targetPlace,
                    },
                  })
                }
                data-testid="stk-suggest"
              >
                Review and request these
              </Button>
            </div>
          </div>
        </Callout>
      )}
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={cols}
          rows={data.items}
          onRowClick={(result) => setOpen(result.id)}
          empty={{
            icon: 'truck',
            title: status === 'open' ? 'Nothing is waiting' : 'No transfers yet',
            text:
              role === 'branch'
                ? 'When you run low, request stock from the warehouse here.'
                : 'Requests from branches and stock you send show up here.',
          }}
        />
      )}
      {data && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
      <TransferSheet
        open={!!form}
        onClose={() => setForm(null)}
        ctx={ctx}
        prefill={form?.prefill}
        onDone={() => bump()}
      />
      <TransferDetail id={open} onClose={() => setOpen(null)} onChanged={() => bump()} />
    </div>
  );
}
