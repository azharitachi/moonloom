import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../api/adminApi.js';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import Button from '../../../shared/components/ui/Button.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { variantText } from '../../../shared/lib/options.js';

// What this branch has on its shelves. Change the numbers, then save. The shop's total is the sum of its open branches.
export default function BranchStock({ branch, onSaved, api }) {
  const read = api?.stock || ((params) => adminApi.branches.stock(branch.id, params));
  const write = api?.saveStock || ((items) => adminApi.branches.saveStock(branch.id, items));
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [edits, setEdits] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const { stock: tracked } = useSettings(); // with stock tracking the numbers are only read here; they change through Stock
  const limit = 30;

  const load = () =>
    read({ q: dq, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    setPage(1);
  }, [dq]);
  useEffect(() => {
    load();
  }, [branch.id, dq, page]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = Object.keys(edits).length;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await write(
        Object.entries(edits).map(([variantId, stock]) => ({ variantId, stock: Number(stock) })),
      );
      toast('Stock saved');
      setEdits({});
      await load();
      onSaved?.();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / limit)) : 1;

  return (
    <div className="stack" style={{ gap: 12 }}>
      <input
        className="input"
        type="search"
        placeholder="Search products or SKU…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search products"
      />
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : !data.items.length ? (
        <p className="muted">No products found.</p>
      ) : (
        <ul className="osum-lines">
          {data.items.map((item) => (
            <li key={item.variant_id}>
              <span className="grow">
                {item.name}
                <br />
                <span className="muted">
                  {variantText(item) || 'Standard'}
                  {item.sku ? ` · ${item.sku}` : ''}
                </span>
              </span>
              {tracked ? (
                <b>{item.stock}</b>
              ) : (
                <input
                  className="input"
                  style={{ width: 90 }}
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  aria-label={`Stock of ${item.name}`}
                  value={edits[item.variant_id] ?? item.stock}
                  onChange={(event) =>
                    setEdits((previousEdits) =>
                      String(item.stock) === event.target.value
                        ? Object.fromEntries(
                            Object.entries(previousEdits).filter(
                              ([key]) => key !== item.variant_id,
                            ),
                          )
                        : { ...previousEdits, [item.variant_id]: event.target.value },
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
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
      {tracked ? (
        <p className="muted" style={{ margin: 0 }}>
          Stock changes when you receive a delivery, count or write off.{' '}
          <Link to="/admin/stock">Open Stock</Link>
        </p>
      ) : (
        <Button loading={busy} disabled={!dirty} onClick={save}>
          {dirty ? `Save ${dirty} change${dirty === 1 ? '' : 's'}` : 'No changes yet'}
        </Button>
      )}
    </div>
  );
}
