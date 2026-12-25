import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import Button from '../../shared/components/ui/Button.jsx';
import { ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';

const ROWS = [
  ['products', 'products'],
  ['categories', 'categories'],
  ['orders', 'orders'],
  ['customers', 'customer accounts'],
  ['staff', 'staff logins (managers, cashiers, storekeepers, pharmacists)'],
  ['branches', 'branches'],
  ['warehouses', 'warehouses'],
  ['promotions', 'promotions and coupons'],
  ['prescriptions', 'prescriptions'],
];

// "Clear all store data": a sidebar panel that says what will go and only unlocks after the admin types the word.
export default function ClearDataSheet({ open, onClose }) {
  const [counts, setCounts] = useState(null);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setWord('');
    setError('');
    setCounts(null);
    adminApi
      .clearPreview()
      .then((result) => setCounts(result.would_delete))
      .catch((failure) => setError(failure.message));
  }, [open]);

  const ready = word.trim().toLowerCase() === 'delete';
  const clear = async () => {
    setBusy(true);
    setError('');
    try {
      await adminApi.clearAll(word);
      toast('All store data cleared');
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Clear all store data"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep my data
          </Button>
          <Button
            variant="danger"
            loading={busy}
            disabled={!ready || busy}
            onClick={clear}
            data-testid="clear-confirm"
          >
            Delete everything
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 14 }} data-testid="clear-panel">
        <Callout tone="warn" title="This cannot be undone">
          Your shop goes back to empty. Nothing can be brought back afterwards, so keep a copy of
          anything you need.
        </Callout>
        {counts ? (
          <div>
            <b>What will be deleted</b>
            <ul className="clear-list">
              {ROWS.map(([key, label]) => (
                <li key={key}>
                  <b>{counts[key]}</b> {label}
                </li>
              ))}
            </ul>
            <p className="muted">
              Also deleted: stock, transfers, expiry batches, till shifts and sales, and custom
              filters.
            </p>
            <p className="muted">
              Kept: your admin login, the store name, logo and colours, your settings, and the
              add-ons on your plan.
            </p>
          </div>
        ) : error ? null : (
          <Spinner />
        )}
        <Field
          label="Type delete to confirm"
          value={word}
          onChange={(event) => setWord(event.target.value)}
          autoComplete="off"
          placeholder="delete"
          data-testid="clear-word"
        />
        <ErrorMessage message={error} />
      </div>
    </Sheet>
  );
}
