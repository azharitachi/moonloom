import { useEffect, useState } from 'react';
import { stockApi } from '../../api/stockApi.js';
import { useDebounce } from '../../../shared/hooks/useDebounce.js';
import { formatPrice } from '../../../shared/lib/format.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Toolbar from '../ui/Toolbar.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, TableSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Pagination from '../../../shared/components/ui/Pagination.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import {
  BEARER_LABEL,
  KIND_LABEL,
  REASON_LABEL,
  STATUS_TONE,
  STATUS_WORD,
  day,
  expiryDay,
  optionOf,
  signed,
} from './common.jsx';
import { WriteOffSheet } from './StockSheets.jsx';

// ---- what this place has, with min levels, batches and the actions ------------------------------------------------------------------------
export function StockTab({ ctx }) {
  const { scope, reloadKey, bump, role, settings } = ctx;
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const [low, setLow] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [levels, setLevels] = useState(null); // null = not editing, else { variant_id: { min, target } }
  const [target, setTarget] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const limit = 30;
  useEffect(() => {
    setPage(1);
  }, [dq, low, scope.loc_id]);
  useEffect(() => {
    stockApi
      .stock({ ...scope, q: dq, low: low ? 1 : 0, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [dq, low, page, scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (result, key, value) =>
    setLevels((previousLevels) => ({
      ...previousLevels,
      [result.variant_id]: {
        min: result.min_qty,
        target: result.target_qty,
        ...previousLevels[result.variant_id],
        [key]: value,
      },
    }));
  const saveLevels = async () => {
    setBusy(true);
    setError('');
    try {
      await stockApi.saveLevels({
        ...scope,
        items: Object.entries(levels).map(([variant_id, value]) => ({
          variant_id,
          min_qty: Number(value.min) || 0,
          target_qty: Number(value.target) || 0,
        })),
      });
      toast('Minimums saved');
      setLevels(null);
      bump();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const writeOff = (result, extra) => ({
    variant_id: result.variant_id,
    name: result.name,
    option: optionOf(result),
    ...extra,
  });
  const cols = [
    {
      key: 'name',
      label: 'Product',
      primary: true,
      render: (result) => (
        <>
          <b>{result.name}</b>
          {result.has_expiry && (
            <>
              {' '}
              <Badge tone="info">Expiry</Badge>
            </>
          )}
          <br />
          <span className="muted">
            {optionOf(result) || 'Standard'}
            {result.sku ? ` · ${result.sku}` : ''}
          </span>
          {!levels &&
            result.batches.map((batch) => (
              <div key={batch.id} className="stk-batch" data-testid="stk-batch">
                <span>
                  Batch {batch.batch_no || '—'} · expires {expiryDay(batch.expiry_date)}{' '}
                  {batch.status === 'quarantine' && <Badge tone="danger">Expired</Badge>}
                </span>
                <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <b>{batch.qty}</b>
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => setTarget(writeOff(result, { batch }))}
                  >
                    Write off
                  </Button>
                </span>
              </div>
            ))}
        </>
      ),
    },
    {
      key: 'stock',
      label: 'In stock',
      align: 'right',
      render: (result) => (
        <b
          className={result.min_qty > 0 && result.stock < result.min_qty ? 'stk-low' : ''}
          data-testid="stk-qty-now"
        >
          {result.stock}
        </b>
      ),
    },
    {
      key: 'min_qty',
      label: 'Minimum',
      align: 'right',
      render: (result) =>
        levels ? (
          <Field
            label="Min"
            type="number"
            min="0"
            inputMode="numeric"
            className="stk-in"
            value={levels[result.variant_id]?.min ?? result.min_qty}
            onChange={(event) => edit(result, 'min', event.target.value)}
            data-testid="stk-min"
          />
        ) : result.min_qty > 0 ? (
          result.min_qty
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      key: 'target_qty',
      label: 'Target',
      align: 'right',
      render: (result) =>
        levels ? (
          <Field
            label="Target"
            type="number"
            min="0"
            inputMode="numeric"
            className="stk-in"
            value={levels[result.variant_id]?.target ?? result.target_qty}
            onChange={(event) => edit(result, 'target', event.target.value)}
            data-testid="stk-target"
          />
        ) : result.target_qty > 0 ? (
          result.target_qty
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      key: 'act',
      label: '',
      render: (result) =>
        !levels && result.stock > 0 && !result.has_expiry ? (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => setTarget(writeOff(result, { max: result.stock }))}
            data-testid="stk-writeoff-open"
          >
            Write off
          </Button>
        ) : null,
    },
  ];
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="stk-stock">
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search a product or SKU…"
        searchTestId="stk-search"
      >
        <Segmented
          value={low ? 'low' : 'all'}
          onChange={(value) => setLow(value === 'low')}
          options={[
            { value: 'all', label: 'All' },
            { value: 'low', label: 'Running low', testid: 'stk-low' },
          ]}
        />
        {levels ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => setLevels(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={busy}
              disabled={!Object.keys(levels).length}
              onClick={saveLevels}
              data-testid="stk-levels-save"
            >
              Save minimums
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="soft"
            onClick={() => setLevels({})}
            data-testid="stk-levels-edit"
          >
            Set minimums
          </Button>
        )}
      </Toolbar>
      {levels && (
        <Callout tone="tip">
          Minimum is when this place counts as running low. Target is how many you want to have
          after a refill.
        </Callout>
      )}
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <div data-testid="stk-rows">
          <DataTable
            columns={cols}
            rows={data.items.map((item) => ({ ...item, id: item.variant_id }))}
            rowTestId="stk-row"
            empty={low ? 'Nothing is running low.' : 'No products found.'}
          />
        </div>
      )}
      {data && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
      <WriteOffSheet
        open={!!target}
        onClose={() => setTarget(null)}
        scope={scope}
        target={target}
        canApprove={role === 'admin'}
        limit={settings?.writeoff_limit || 0}
        onDone={() => bump()}
      />
    </div>
  );
}

// ---- batches that expire soon or already have -----------------------------------------------------------------------------------------------
export function ExpiryTab({ ctx }) {
  const { scope, reloadKey, bump, role, settings } = ctx;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [target, setTarget] = useState(null);
  useEffect(() => {
    stockApi
      .expiry(scope)
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = [
    {
      key: 'name',
      label: 'Product',
      primary: true,
      render: (result) => (
        <>
          <b>{result.name}</b>
          <br />
          <span className="muted">
            {optionOf(result) || 'Standard'}
            {scope.loc_id ? '' : ` · ${result.loc_name || ''}`}
          </span>
        </>
      ),
    },
    { key: 'batch_no', label: 'Batch', render: (result) => result.batch_no || '—' },
    {
      key: 'expiry_date',
      label: 'Expires',
      render: (result) => (
        <>
          {expiryDay(result.expiry_date)}
          <br />
          <span className={result.days_left != null && result.days_left < 0 ? 'stk-low' : 'muted'}>
            {result.days_left == null
              ? ''
              : result.days_left < 0
                ? `${-result.days_left} days ago`
                : result.days_left === 0
                  ? 'today'
                  : `in ${result.days_left} days`}
          </span>
        </>
      ),
    },
    { key: 'qty', label: 'Units', align: 'right' },
    {
      key: 'act',
      label: '',
      render: (response) => (
        <Button
          size="sm"
          variant={response.status === 'quarantine' ? 'danger' : 'ghost'}
          onClick={(event) => {
            event.stopPropagation();
            setTarget({
              variant_id: response.variant_id,
              name: response.name,
              option: optionOf(response),
              batch: response,
            });
          }}
          data-testid="stk-expiry-writeoff"
        >
          Write off
        </Button>
      ),
    },
  ];
  if (!data) return error ? <ErrorMessage message={error} /> : <TableSkeleton />;
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="stk-expiry">
      {data.expired.length > 0 && (
        <Callout
          tone="danger"
          title={`${data.expired.length} batch${data.expired.length === 1 ? ' has' : 'es have'} expired`}
        >
          These are held back from sale. Write them off, or return them to the supplier.
        </Callout>
      )}
      {data.expired.length > 0 && (
        <>
          <b>Expired</b>
          <DataTable columns={cols} rows={data.expired} />
        </>
      )}
      <b>Expiring in the next {data.warn_days} days</b>
      <DataTable
        columns={cols}
        rows={data.soon}
        empty={{
          icon: 'check',
          title: 'Nothing is close to expiring',
          text: 'Products marked “Has an expiry date” show up here as their dates get near.',
        }}
      />
      <WriteOffSheet
        open={!!target}
        onClose={() => setTarget(null)}
        scope={
          scope.loc_id
            ? scope
            : { loc_type: target?.batch?.loc_type, loc_id: target?.batch?.loc_id }
        }
        target={target}
        canApprove={role === 'admin'}
        limit={settings?.writeoff_limit || 0}
        onDone={() => bump()}
      />
    </div>
  );
}

// ---- write-offs and counts that found less: staff see theirs, the owner approves ----------------------------------------------------------------------------------------------
export function WriteOffsTab({ ctx }) {
  const { scope, reloadKey, bump, role } = ctx;
  const [status, setStatus] = useState(role === 'admin' ? 'pending' : '');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [view, setView] = useState(null); // the request whose details are open
  const toast = useToast();
  const limit = 20;
  useEffect(() => {
    setPage(1);
  }, [status, scope.loc_id]);
  useEffect(() => {
    stockApi
      .adjustments({ ...scope, status, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [status, page, scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (id, action, note) => {
    setBusy(id);
    setError('');
    try {
      await stockApi.decide(id, action, note);
      toast(action === 'approve' ? 'Approved: stock reduced' : 'Rejected');
      setView(null);
      bump();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy('');
    }
  };
  const cols = [
    {
      key: 'name',
      label: 'Product',
      primary: true,
      render: (value) => (
        <>
          <b>{value.name}</b> <span className="muted">{optionOf(value)}</span>
          <br />
          <span className="muted">
            {value.number} · {value.loc_name}
          </span>
        </>
      ),
    },
    {
      key: 'reason',
      label: 'Reason',
      render: (value) =>
        value.kind === 'count' ? (
          'Stock count'
        ) : (
          <>
            {REASON_LABEL[value.reason] || value.reason}
            <br />
            <span className="muted">{BEARER_LABEL[value.bearer] || 'Store'} bears it</span>
          </>
        ),
    },
    {
      key: 'qty',
      label: 'Units',
      align: 'right',
      render: (value) => (
        <>
          <b>{value.kind === 'count' ? signed(value.qty) : `−${value.qty}`}</b>
          <br />
          <span className="muted">{formatPrice(value.value)}</span>
        </>
      ),
    },
    {
      key: 'created_name',
      label: 'Requested',
      render: (value) => (
        <>
          {value.created_name || '—'}
          <br />
          <span className="muted">{day(value.created_at)}</span>
        </>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (value) => (
        <Badge tone={STATUS_TONE[value.status]}>{STATUS_WORD[value.status] || value.status}</Badge>
      ),
    },
    {
      key: 'act',
      label: '',
      render: (batch) =>
        role === 'admin' && batch.status === 'pending' ? (
          <div className="stk-decide" onClick={(event) => event.stopPropagation()}>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setView(batch)}
              data-testid="stk-adj-reject-open"
            >
              Reject
            </Button>
            <Button
              size="xs"
              loading={busy === batch.id}
              onClick={() => decide(batch.id, 'approve')}
              data-testid="stk-adj-approve"
            >
              Approve
            </Button>
          </div>
        ) : null,
    },
  ];
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="stk-writeoffs">
      <Segmented
        value={status}
        onChange={setStatus}
        options={[
          { value: 'pending', label: 'Waiting', testid: 'stk-wo-pending' },
          { value: 'approved', label: 'Approved', testid: 'stk-wo-approved' },
          { value: 'rejected', label: 'Rejected', testid: 'stk-wo-rejected' },
          { value: '', label: 'All', testid: 'stk-wo-all' },
        ]}
      />
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <>
          {data.items.length > 0 && (
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Click a row to see the note, the photo and who asked for it.
            </p>
          )}
          <DataTable
            columns={cols}
            rows={data.items}
            rowTestId="stk-adj"
            onRowClick={setView}
            empty={status === 'pending' ? 'Nothing is waiting for approval.' : 'Nothing here.'}
          />
        </>
      )}
      {data && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
      <WriteOffDetails
        a={view}
        canDecide={role === 'admin'}
        busy={busy}
        onClose={() => setView(null)}
        onDecide={decide}
      />
    </div>
  );
}

function WriteOffDetails({ a: value, canDecide, busy, onClose, onDecide }) {
  const [rejecting, setRejecting] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => {
    setRejecting(false);
    setWhy('');
  }, [value?.id]);
  const rows =
    value &&
    [
      ['Product', `${value.name} ${optionOf(value)}`.trim()],
      ['Place', value.loc_name],
      value.kind === 'count'
        ? ['Counted difference', signed(value.qty)]
        : ['Units written off', `${value.qty}`],
      ['Value', formatPrice(value.value)],
      value.kind === 'count' ? null : ['Reason', REASON_LABEL[value.reason] || value.reason],
      value.kind === 'count' ? null : ['Who bears the loss', BEARER_LABEL[value.bearer] || 'Store'],
      value.batch_no
        ? [
            'Batch',
            `${value.batch_no}${value.expiry_date ? ` · expires ${day(value.expiry_date)}` : ''}`,
          ]
        : null,
      ['Note', value.note || '—'],
      ['Requested by', `${value.created_name || '—'} · ${day(value.created_at)}`],
      value.status !== 'pending'
        ? ['Decided by', `${value.decided_name || '—'} · ${day(value.decided_at)}`]
        : null,
    ].filter(Boolean);
  const pending = value?.status === 'pending';
  return (
    <Sheet
      open={!!value}
      onClose={onClose}
      title={value ? `${value.kind === 'count' ? 'Stock count' : 'Write-off'} ${value.number}` : ''}
      variant="drawer"
      footer={
        value && canDecide && pending ? (
          rejecting ? (
            <div className="row">
              <Button variant="ghost" className="grow" onClick={() => setRejecting(false)}>
                Back
              </Button>
              <Button
                variant="danger"
                className="grow"
                disabled={!why.trim()}
                loading={busy === value.id}
                onClick={() => onDecide(value.id, 'reject', why)}
                data-testid="stk-adj-reject"
              >
                Reject
              </Button>
            </div>
          ) : (
            <div className="row">
              <Button
                variant="ghost"
                className="grow"
                onClick={() => setRejecting(true)}
                data-testid="stk-adj-d-reject-open"
              >
                Reject…
              </Button>
              <Button
                className="grow"
                loading={busy === value.id}
                onClick={() => onDecide(value.id, 'approve')}
                data-testid="stk-adj-d-approve"
              >
                Approve
              </Button>
            </div>
          )
        ) : null
      }
    >
      {value && (
        <div className="stack" style={{ gap: 12 }} data-testid="stk-adj-details">
          <div className="row between" style={{ alignItems: 'center' }}>
            <span className="muted">{KIND_LABEL[value.kind] || 'Write-off'}</span>
            <Badge tone={STATUS_TONE[value.status]}>
              {STATUS_WORD[value.status] || value.status}
            </Badge>
          </div>
          <dl className="stk-facts">
            {rows.map(([key, other]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{other}</dd>
              </div>
            ))}
          </dl>
          {value.photo_url && (
            <a href={value.photo_url} target="_blank" rel="noreferrer">
              <img
                src={value.photo_url}
                alt="Proof"
                style={{ width: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 10 }}
              />
            </a>
          )}
          {rejecting && (
            <Field
              label="Why not?"
              required
              maxLength={300}
              value={why}
              onChange={(event) => setWhy(event.target.value)}
              data-testid="stk-adj-note"
            />
          )}
        </div>
      )}
    </Sheet>
  );
}

// ---- the ledger: every change to stock, newest first --------------------------------------------------------------------------------------
export function HistoryTab({ ctx }) {
  const { scope, reloadKey } = ctx;
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const limit = 30;
  useEffect(() => {
    setPage(1);
  }, [kind, scope.loc_id]);
  useEffect(() => {
    stockApi
      .movements({ ...scope, kind, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [kind, page, scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = [
    { key: 'at', label: 'When', render: (result) => day(result.at) },
    {
      key: 'name',
      label: 'Product',
      primary: true,
      render: (result) => (
        <>
          <b>{result.name}</b>
          <br />
          <span className="muted">
            {optionOf(result) || 'Standard'}
            {result.batch_no ? ` · batch ${result.batch_no}` : ''}
            {scope.loc_id ? '' : ` · ${result.loc_name || ''}`}
          </span>
        </>
      ),
    },
    {
      key: 'kind',
      label: 'What happened',
      render: (result) => KIND_LABEL[result.kind] || result.kind,
    },
    {
      key: 'delta',
      label: 'Change',
      align: 'right',
      render: (result) => (
        <b className={result.delta < 0 ? 'stk-low' : ''}>
          {result.delta > 0 ? `+${result.delta}` : result.delta}
        </b>
      ),
    },
    { key: 'by_name', label: 'By', render: (result) => result.by_name || '—' },
  ];
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="stk-history">
      <div className="stk-bar">
        <Select
          label="Show"
          value={kind}
          onChange={setKind}
          options={[
            { value: '', label: 'Everything' },
            ...Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label })),
          ]}
        />
      </div>
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <DataTable columns={cols} rows={data.items} empty="No stock changes yet." />
      )}
      {data && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
    </div>
  );
}

// ---- deliveries received here ----------------------------------------------------------------------------------------------------------------------
export function ReceiptsTab({ ctx }) {
  const { scope, reloadKey } = ctx;
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const limit = 20;
  useEffect(() => {
    stockApi
      .receipts({ ...scope, page, limit })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [page, scope.loc_type, scope.loc_id, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = [
    { key: 'number', label: 'Delivery', primary: true, render: (result) => <b>{result.number}</b> },
    {
      key: 'supplier',
      label: 'Supplier',
      render: (result) => (
        <>
          {result.supplier || '—'}
          {result.reference ? (
            <>
              <br />
              <span className="muted">{result.reference}</span>
            </>
          ) : null}
        </>
      ),
    },
    { key: 'units', label: 'Units', align: 'right' },
    {
      key: 'value',
      label: 'Cost',
      align: 'right',
      render: (result) => (result.value ? formatPrice(result.value) : '—'),
    },
    {
      key: 'created_at',
      label: 'Received',
      render: (result) => (
        <>
          {day(result.created_at)}
          <br />
          <span className="muted">{result.by_name || ''}</span>
        </>
      ),
    },
  ];
  return (
    <div className="stack" style={{ gap: 12 }} data-testid="stk-receipts">
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={cols}
          rows={data.items}
          empty={{
            icon: 'truck',
            title: 'No deliveries yet',
            text: 'Use “Receive stock” when a delivery arrives.',
          }}
        />
      )}
      {data && <Pagination page={page} total={data.total} limit={limit} onChange={setPage} />}
    </div>
  );
}
