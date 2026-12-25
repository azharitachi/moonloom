import { useEffect, useState } from 'react';
import { posApi } from '../../api/posApi.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';

// Start of the day: how much cash is in the drawer.
export function OpenShift({ onOpened, onLogout, branch }) {
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await posApi.openShift(Math.floor(Number(cash) || 0));
      onOpened();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={go} className="shift-card">
      <h1>Open your shift</h1>
      <p className="muted">
        {branch?.name}. Count the cash in the drawer and enter it. You can't sell until the shift is
        open.
      </p>
      <Field
        label="Cash in the drawer"
        type="number"
        min="0"
        inputMode="numeric"
        value={cash}
        onChange={(event) => setCash(event.target.value)}
        prefix="Rs."
        data-testid="opening-cash"
        autoFocus
      />
      <div className="quick">
        {[0, 5000, 10000, 20000].map((item) => (
          <button key={item} type="button" onClick={() => setCash(String(item))}>
            {item === 0 ? 'Empty drawer' : formatPrice(item)}
          </button>
        ))}
      </div>
      <ErrorMessage message={error} />
      <div className="pos-actions" style={{ marginTop: 12 }}>
        <Button type="submit" size="lg" loading={busy} data-testid="open-shift">
          Open shift
        </Button>
        <Button type="button" variant="ghost" onClick={onLogout}>
          Log out
        </Button>
      </div>
    </form>
  );
}

// End of the day: count the drawer, see the difference.
export function CloseShift({ open, onClose, onClosed }) {
  const [text, setText] = useState(null);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  useEffect(() => {
    if (open) {
      setDone(null);
      setCounted('');
      setNote('');
      setError('');
      posApi
        .shift()
        .then((result) => setText(result.shift))
        .catch((failure) => setError(failure.message));
    }
  }, [open]);
  const diff =
    counted === '' || !text ? null : Math.floor(Number(counted) || 0) - text.expected_cash;
  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      setDone(
        (await posApi.closeShift(Math.floor(Number(counted) || 0), note.trim() || undefined)).shift,
      );
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={done ? () => onClosed() : onClose}
      variant="drawer"
      title={done ? 'Shift closed' : 'Close shift'}
      footer={
        done ? (
          <Button onClick={onClosed} data-testid="shift-done">
            Done
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Keep selling
            </Button>
            <Button
              disabled={counted === ''}
              loading={busy}
              onClick={submit}
              data-testid="confirm-close-shift"
            >
              Close shift
            </Button>
          </>
        )
      }
    >
      {text && !done && (
        <>
          <Summary s={text} />
          <Field
            label="Cash counted in the drawer"
            type="number"
            min="0"
            inputMode="numeric"
            value={counted}
            onChange={(event) => setCounted(event.target.value)}
            prefix="Rs."
            data-testid="counted-cash"
          />
          {diff !== null && (
            <p data-testid="shift-diff" style={{ fontWeight: 600 }}>
              {diff === 0
                ? 'The drawer matches.'
                : diff > 0
                  ? `Over by ${formatPrice(diff)}`
                  : `Short by ${formatPrice(-diff)}`}
            </p>
          )}
          {diff !== null && diff !== 0 && (
            <Field
              label="Why is it different?"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
              data-testid="shift-note"
            />
          )}
          <ErrorMessage message={error} />
        </>
      )}
      {done && (
        <>
          <Summary s={done} />
          <p data-testid="shift-result">
            {done.difference === 0
              ? 'The drawer matched.'
              : `Difference: ${formatPrice(done.difference)}`}
          </p>
        </>
      )}
      {!text && <ErrorMessage message={error} />}
    </Sheet>
  );
}

export function Summary({ s: text }) {
  const row = (key, value) => (
    <div>
      <span>{key}</span>
      <span>{value}</span>
    </div>
  );
  return (
    <div className="pos-totals">
      {row('Opened', formatDate(text.opened_at))}
      {row('Opening cash', formatPrice(text.opening_cash))}
      {row(`Sales (${text.sales_count})`, formatPrice(text.sales_total))}
      {row('Cash sales', formatPrice(text.by_method.cash))}
      {row('Card sales', formatPrice(text.by_method.card))}
      {row('Wallet sales', formatPrice(text.by_method.wallet))}
      {text.refunds_count > 0 &&
        row(`Refunds (${text.refunds_count})`, `−${formatPrice(text.refunds_total)}`)}
      <div className="big">
        <span>Cash expected</span>
        <span data-testid="expected-cash">{formatPrice(text.expected_cash)}</span>
      </div>
    </div>
  );
}
