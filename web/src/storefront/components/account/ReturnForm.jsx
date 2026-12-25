import { useState } from 'react';
import { accountApi } from '../../api/accountApi.js';
import { LIMITS as limits } from '../../../shared/lib/limits.js';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import ReturnMedia from './ReturnMedia.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import ReturnItems, {
  pickedItems,
  pickedWorth,
} from '../../../shared/components/account/ReturnItems.jsx';

// The customer chooses what to send back and why. The store decides what happens next.
// request / upload default to the signed-in customer's; guests pass their own (order number + phone travel with them)
export default function ReturnForm({ order, reasons, onDone, request, upload }) {
  const [value, setValue] = useState({});
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [media, setMedia] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = pickedItems(value);
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!items.length) {
      setError('Tick the items you want to return.');
      return;
    }
    if (!reason) {
      setError('Choose a reason for the return.');
      return;
    }
    setBusy(true);
    try {
      await (request || ((body) => accountApi.requestReturn(order.id, body)))({
        items,
        reason,
        note,
        media: media.map((item) => item.url),
      });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" style={{ gap: 14 }} onSubmit={submit}>
      <p className="muted">
        Order {order.order_number}. You can ask for a return until{' '}
        {formatDate(order.return_info.until)}.
      </p>
      <ReturnItems
        order={order}
        value={value}
        onChange={(other) => {
          setValue(other);
          setError('');
        }}
      />
      <div className="field">
        <span className="field-label">Why are you returning it?</span>
        <Select
          value={reason}
          onChange={(other) => {
            setReason(other);
            setError('');
          }}
          label="Reason for the return"
          placeholder="Choose a reason"
          options={reasons.map((currentReason) => ({ value: currentReason, label: currentReason }))}
        />
      </div>
      <Field
        label="Anything else we should know?"
        optional
        maxLength={limits.riderNote}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <ReturnMedia value={media} onChange={setMedia} upload={upload} />
      {items.length > 0 && (
        <p className="muted">
          Items value: <strong>{formatPrice(pickedWorth(order, value))}</strong>. The store confirms
          the final refund.
        </p>
      )}
      <ErrorMessage message={error} />
      <Button type="submit" loading={busy}>
        Send return request
      </Button>
    </form>
  );
}
