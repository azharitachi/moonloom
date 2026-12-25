import { useEffect, useRef, useState } from 'react';
import { stockApi } from '../../api/stockApi.js';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { variantText } from '../../../shared/lib/options.js';
import Badge from '../ui/Badge.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import './stock.css';

export const optionOf = (result) => variantText(result) || '';
export const day = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '';
export const expiryDay = (expiry_date) =>
  expiry_date
    ? new Date(`${expiry_date}T00:00:00`).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : 'No date';
export const whole = (value) =>
  value === '' || value === null || value === undefined ? NaN : Number(value);

export const REASONS = [
  { value: 'expired', label: 'Expired' },
  { value: 'damaged', label: 'Damaged or broken' },
  { value: 'lost', label: 'Lost or missing' },
  { value: 'theft', label: 'Stolen' },
  { value: 'returned_to_supplier', label: 'Sent back to the supplier' },
  { value: 'other', label: 'Something else' },
];
export const REASON_LABEL = Object.fromEntries(
  REASONS.map((reason) => [reason.value, reason.label]),
);
export const BEARERS = [
  { value: 'store', label: 'Our store takes the loss' },
  { value: 'supplier', label: 'The supplier will credit us' },
];
export const BEARER_LABEL = { store: 'Store', supplier: 'Supplier' };
export const signed = (number) => (number > 0 ? `+${number}` : String(number));
export const KIND_LABEL = {
  sale: 'Sold',
  return: 'Came back',
  receive: 'Received',
  transfer_out: 'Sent out',
  transfer_in: 'Arrived',
  writeoff: 'Written off',
  count: 'Counted',
  expired: 'Expired',
  opening: 'Opening stock',
};
export const STATUS_TONE = {
  requested: 'info',
  approved: 'info',
  dispatched: 'warn',
  received: 'ok',
  rejected: 'danger',
  cancelled: 'neutral',
  pending: 'warn',
};
export const STATUS_WORD = {
  requested: 'Requested',
  approved: 'Approved',
  dispatched: 'On the way',
  received: 'Received',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  pending: 'Waiting for the owner',
};

// The whole catalogue, ready to pick from; the box above only narrows it. `source` (a warehouse id) shows what that warehouse can give.
const PAGE = 30;
export function ItemPicker({
  scope,
  onPick,
  taken = [],
  source = '',
  placeholder = 'Search a product or SKU…',
  testid = 'stk-pick',
}) {
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 250);
  const [list, setList] = useState({ items: [], total: 0, page: 0, busy: true });
  const [have, setHave] = useState({});
  const latest = useRef(0);
  const load = (page, replace) => {
    const mine = ++latest.current; // an older answer must not replace a newer one
    setList((current) => ({ ...current, busy: true }));
    const ask = () => stockApi.items({ ...scope, q: dq.trim(), page, limit: PAGE });
    return ask()
      .catch(() => ask()) // one more try: a single failed request should not look like "no product matches"
      .then((result) => {
        if (mine !== latest.current) return;
        setList((current) => ({
          items: replace ? result.items : [...current.items, ...result.items],
          total: result.total ?? result.items.length,
          page,
          busy: false,
        }));
      })
      .catch(() => {
        if (mine === latest.current) setList({ items: [], total: 0, page, busy: false });
      });
  };
  useEffect(() => {
    load(1, true);
  }, [dq, scope.loc_type, scope.loc_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const ids = list.items.map((item) => item.variant_id).join(',');
  useEffect(() => {
    if (!source || !ids) {
      setHave({});
      return undefined;
    }
    let live = true;
    stockApi
      .availability(source, ids.split(','))
      .then((result) => live && setHave(result.items || {}))
      .catch(() => live && setHave({}));
    return () => {
      live = false;
    };
  }, [source, ids]);
  const added = list.items.filter((item) => taken.includes(item.variant_id)).length;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input
        className="input"
        type="search"
        placeholder={placeholder}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        aria-label="Search products"
        data-testid={`${testid}-q`}
      />
      {list.items.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>
          {list.busy ? 'Loading products…' : 'No product matches.'}
        </p>
      ) : (
        <>
          <p className="muted stk-count" style={{ margin: 0 }}>
            {list.total} {list.total === 1 ? 'product' : 'products'}
            {added ? ` · ${taken.length} picked` : ''}
          </p>
          <ul className="osum-lines stk-found" data-testid={`${testid}-results`}>
            {list.items.map((item) => {
              const done = taken.includes(item.variant_id);
              const there = have[item.variant_id];
              return (
                <li key={item.variant_id}>
                  <span className="grow">
                    <b>{item.name}</b>
                    <br />
                    <span className="muted">
                      {optionOf(item) || 'Standard'}
                      {item.sku ? ` · ${item.sku}` : ''} · {item.stock} here
                      {item.has_expiry ? ' · has expiry date' : ''}
                    </span>
                    {source && there && (
                      <>
                        <br />
                        <span className={there.sellable > 0 ? 'stk-avail' : 'stk-avail none'}>
                          {there.sellable > 0
                            ? `${there.sellable} available at the warehouse`
                            : 'Out of stock at the warehouse'}
                        </span>
                      </>
                    )}
                  </span>
                  {done ? (
                    <Badge tone="ok">Added</Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="soft"
                      onClick={() => onPick(item)}
                      data-testid={`${testid}-add`}
                    >
                      Add
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {list.items.length < list.total && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={list.busy}
              onClick={() => load(list.page + 1, false)}
              data-testid={`${testid}-more`}
            >
              {list.busy ? 'Loading…' : `Show more (${list.total - list.items.length} left)`}
            </button>
          )}
        </>
      )}
    </div>
  );
}

// A row of "name / option" with a quantity box, used in every list of lines.
export function LineName({ r: result }) {
  return (
    <span className="grow">
      <b>{result.name}</b>
      <br />
      <span className="muted">
        {optionOf(result) || 'Standard'}
        {result.sku ? ` · ${result.sku}` : ''}
      </span>
    </span>
  );
}
export function Qty({ label, value, onChange, max, testid, ...rest }) {
  return (
    <Field
      label={label}
      type="number"
      inputMode="numeric"
      min="0"
      max={max}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      data-testid={testid}
      {...rest}
    />
  );
}
