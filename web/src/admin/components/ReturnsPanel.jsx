import { useState } from 'react';
import { RETURN_STATUS } from '../../shared/lib/returns.js';
import { formatPrice } from '../../shared/lib/format.js';
import ReturnItems, {
  pickedItems,
  pickedWorth,
} from '../../shared/components/account/ReturnItems.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';

// Seller side of returns, shown inside an open order.
//  - ReturnRequests: what customers asked for -> approve / refuse / mark received
//  - MarkReturnedForm: the seller records a return that already happened
export function ReturnRequests({ order, busy, onAct }) {
  const [mode, setMode] = useState(null); // { id, kind: 'reject' | 'receive' }
  const [note, setNote] = useState('');
  const [refund, setRefund] = useState('');
  const [restock, setRestock] = useState(true);
  const open = (order.returns || []).filter((currentReturn) =>
    ['requested', 'approved'].includes(currentReturn.status),
  );
  if (!open.length) return null;
  const done = (result, action, extra = {}) =>
    onAct(result.id, { action, note, ...extra }).then(() => {
      setMode(null);
      setNote('');
    });
  return open.map((item) => (
    <div key={item.id} className="card stack" style={{ gap: 10 }}>
      <div className="row between">
        <strong>{RETURN_STATUS[item.status][0]}</strong>
        <span className={`badge badge-${RETURN_STATUS[item.status][1]}`}>{item.status}</span>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {item.items.map((entry) => `${entry.qty} × ${entry.name}`).join(', ')}
        <br />
        Reason: {item.reason}
        {item.note && <> · “{item.note}”</>}
        <br />
        Items value: {formatPrice(item.refund)}
      </p>
      {mode?.id !== item.id ? (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {item.status === 'requested' && (
            <Button size="sm" loading={busy} onClick={() => done(item, 'approve')}>
              Approve
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMode({ id: item.id, kind: 'receive' });
              setRefund(String(item.refund));
              setNote('');
            }}
          >
            Mark as received
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setMode({ id: item.id, kind: 'reject' });
              setNote('');
            }}
          >
            Refuse
          </Button>
        </div>
      ) : mode.kind === 'reject' ? (
        <div className="stack" style={{ gap: 8 }}>
          <Field
            label="Why is it refused? (the customer sees this)"
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className="row" style={{ gap: 8 }}>
            <Button
              size="sm"
              loading={busy}
              disabled={!note.trim()}
              onClick={() => done(item, 'reject')}
            >
              Refuse return
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
              Back
            </Button>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          <Field
            label="Refund"
            prefix="Rs."
            type="number"
            min="0"
            inputMode="numeric"
            value={refund}
            onChange={(event) => setRefund(event.target.value)}
            hint="Pay it back yourself (bank transfer, JazzCash, cash). The amount is saved and shown to the customer."
          />
          <Field
            label="Note for the customer"
            optional
            maxLength={500}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            example="Refunded to your JazzCash on 24 Nov"
          />
          <label className="row between">
            <span>
              <strong>Put the items back in stock</strong>
            </span>
            <Switch checked={restock} onChange={setRestock} label="Put back in stock" />
          </label>
          <div className="row" style={{ gap: 8 }}>
            <Button
              size="sm"
              loading={busy}
              onClick={() => done(item, 'receive', { refund, restock })}
            >
              Mark as received
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
              Back
            </Button>
          </div>
        </div>
      )}
    </div>
  ));
}

export function MarkReturnedForm({ order, reasons, saving, onSave, onCancel }) {
  const [value, setValue] = useState({});
  const [reason, setReason] = useState('Other');
  const [refund, setRefund] = useState('');
  const [restock, setRestock] = useState(true);
  const [note, setNote] = useState('');
  const worth = pickedWorth(order, value);
  return (
    <form
      className="stack"
      style={{ gap: 12 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          items: pickedItems(value),
          reason,
          refund: refund === '' ? undefined : refund,
          restock,
          note,
        });
      }}
    >
      <ReturnItems order={order} value={value} onChange={setValue} />
      <div className="field">
        <span className="field-label">Reason</span>
        <Select
          value={reason}
          onChange={setReason}
          label="Reason"
          options={reasons.map((currentReason) => ({ value: currentReason, label: currentReason }))}
        />
      </div>
      <Field
        label="Refund"
        prefix="Rs."
        type="number"
        min="0"
        inputMode="numeric"
        value={refund}
        placeholder={String(worth)}
        onChange={(event) => setRefund(event.target.value)}
        hint="Leave empty to refund the price of the chosen items."
      />
      <Field
        label="Note for the customer"
        optional
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <label className="row between">
        <span>
          <strong>Put the items back in stock</strong>
        </span>
        <Switch checked={restock} onChange={setRestock} label="Put back in stock" />
      </label>
      <div className="row" style={{ gap: 8 }}>
        <Button type="submit" loading={saving} disabled={!pickedItems(value).length}>
          Mark as returned
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
