import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { stockApi } from '../api/stockApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatPrice } from '../../shared/lib/format.js';
import { BEARER_LABEL, REASON_LABEL, day, optionOf } from '../components/stock/common.jsx';
import StockWorkspace from '../components/stock/StockWorkspace.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';

function Tiles({ items }) {
  return (
    <div className="stk-tiles">
      {items.map(([line, value]) => (
        <div key={line} className="stk-tile">
          <b>{value}</b>
          <span>{line}</span>
        </div>
      ))}
    </div>
  );
}
const place = (result) => `${result.name}`;

const REPORT_TYPES = ['value', 'low', 'losses', 'discrepancies'];

function Reports() {
  const { warehouses } = useSettings();
  const [type, setType] = useTabParam(REPORT_TYPES, 'report');
  const [range, setRange] = useState({ from: '', to: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setData(null);
    setError('');
    stockApi
      .report(type, range)
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [type, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
  const dated = type === 'losses' || type === 'discrepancies';
  return (
    <div className="stack" style={{ gap: 14 }} data-testid="stk-reports">
      <Segmented
        value={type}
        onChange={setType}
        options={[
          { value: 'value', label: 'Stock value' },
          { value: 'low', label: 'Running low' },
          { value: 'losses', label: 'Losses' },
          ...(warehouses ? [{ value: 'discrepancies', label: 'Missing in transit' }] : []),
        ]}
      />
      {dated && (
        <div className="form-grid">
          <Field
            label="From"
            type="date"
            value={range.from}
            onChange={(event) => setRange({ ...range, from: event.target.value })}
          />
          <Field
            label="To"
            type="date"
            value={range.to}
            onChange={(event) => setRange({ ...range, to: event.target.value })}
          />
        </div>
      )}
      <ErrorMessage message={error} />
      {!data || data.report !== type ? (
        <PageSkeleton />
      ) : (
        <>
          {type === 'value' && (
            <>
              <Tiles
                items={[
                  ['Units', data.totals.units],
                  ['At cost', formatPrice(data.totals.cost_value)],
                  ['At selling price', formatPrice(data.totals.retail_value)],
                  ['On the way', `${data.totals.in_transit_units} units`],
                ]}
              />
              <DataTable
                columns={[
                  {
                    key: 'name',
                    label: 'Place',
                    primary: true,
                    render: (result) => <b>{place(result)}</b>,
                  },
                  {
                    key: 'type',
                    label: 'Type',
                    render: (result) => (result.type === 'warehouse' ? 'Warehouse' : 'Branch'),
                  },
                  { key: 'units', label: 'Units', align: 'right' },
                  {
                    key: 'cost_value',
                    label: 'At cost',
                    align: 'right',
                    render: (result) => formatPrice(result.cost_value),
                  },
                  {
                    key: 'retail_value',
                    label: 'At price',
                    align: 'right',
                    render: (result) => formatPrice(result.retail_value),
                  },
                ]}
                rows={data.rows}
                empty="No stock anywhere yet."
              />
            </>
          )}
          {type === 'low' && (
            <>
              <Tiles
                items={[
                  ['Items below minimum', data.totals.items],
                  ['Places', data.totals.places],
                  ['Units missing to reach target', data.totals.units_missing],
                ]}
              />
              <DataTable
                columns={[
                  {
                    key: 'name',
                    label: 'Product',
                    primary: true,
                    render: (result) => (
                      <>
                        <b>{result.name}</b>
                        <br />
                        <span className="muted">{result.option || 'Standard'}</span>
                      </>
                    ),
                  },
                  { key: 'loc_name', label: 'Place' },
                  { key: 'stock', label: 'Have', align: 'right' },
                  { key: 'min_qty', label: 'Minimum', align: 'right' },
                  { key: 'missing', label: 'Short by', align: 'right' },
                ]}
                rows={data.rows}
                empty={{
                  icon: 'check',
                  title: 'Nothing is below its minimum',
                  text: 'Set minimums on the Stock tab to be warned here.',
                }}
              />
            </>
          )}
          {type === 'losses' && (
            <>
              <Tiles
                items={[
                  ['Written off', formatPrice(data.totals.value)],
                  ['Units', data.totals.qty],
                  ['Store bears', formatPrice(data.totals.store)],
                  ['Supplier bears', formatPrice(data.totals.supplier)],
                ]}
              />
              {data.pending > 0 && (
                <Callout tone="warn">
                  {data.pending} write-off{data.pending === 1 ? ' is' : 's are'} still waiting for
                  approval and not counted here.
                </Callout>
              )}
              <DataTable
                columns={[
                  {
                    key: 'key',
                    label: 'By reason',
                    primary: true,
                    render: (result) => REASON_LABEL[result.key] || result.key,
                  },
                  { key: 'count', label: 'Write-offs', align: 'right' },
                  { key: 'qty', label: 'Units', align: 'right' },
                  {
                    key: 'value',
                    label: 'Value',
                    align: 'right',
                    render: (result) => formatPrice(result.value),
                  },
                ]}
                rows={data.by_reason}
                empty="No approved write-offs in this period."
              />
              <DataTable
                columns={[
                  { key: 'key', label: 'By place', primary: true },
                  { key: 'qty', label: 'Units', align: 'right' },
                  {
                    key: 'value',
                    label: 'Value',
                    align: 'right',
                    render: (result) => formatPrice(result.value),
                  },
                ]}
                rows={data.by_place}
                empty=""
              />
              <DataTable
                columns={[
                  {
                    key: 'number',
                    label: 'Write-off',
                    primary: true,
                    render: (result) => (
                      <>
                        <b>{result.number}</b>
                        <br />
                        <span className="muted">
                          {result.name} {optionOf(result)}
                        </span>
                      </>
                    ),
                  },
                  { key: 'loc_name', label: 'Place' },
                  {
                    key: 'reason',
                    label: 'Reason',
                    render: (result) =>
                      `${REASON_LABEL[result.reason] || result.reason} · ${BEARER_LABEL[result.bearer] || 'Store'}`,
                  },
                  { key: 'qty', label: 'Units', align: 'right' },
                  {
                    key: 'value',
                    label: 'Value',
                    align: 'right',
                    render: (result) => formatPrice(result.value),
                  },
                  {
                    key: 'decided_at',
                    label: 'Approved',
                    render: (result) => day(result.decided_at),
                  },
                ]}
                rows={data.rows}
                empty=""
              />
            </>
          )}
          {type === 'discrepancies' && (
            <>
              <Tiles
                items={[
                  ['Units missing', data.totals.short],
                  ['Worth', formatPrice(data.totals.value)],
                  ['Transfers affected', data.totals.transfers],
                  ['Units sent in period', data.totals.sent],
                ]}
              />
              <DataTable
                columns={[
                  {
                    key: 'number',
                    label: 'Transfer',
                    primary: true,
                    render: (result) => (
                      <>
                        <b>{result.number}</b>
                        <br />
                        <span className="muted">
                          {result.from_name} → {result.to_name}
                        </span>
                      </>
                    ),
                  },
                  {
                    key: 'name',
                    label: 'Product',
                    render: (result) => `${result.name} ${optionOf(result)}`,
                  },
                  { key: 'qty_sent', label: 'Sent', align: 'right' },
                  { key: 'qty_received', label: 'Received', align: 'right' },
                  { key: 'short', label: 'Missing', align: 'right' },
                  { key: 'at', label: 'When', render: (result) => day(result.at) },
                ]}
                rows={data.rows}
                empty={{
                  icon: 'check',
                  title: 'Everything arrived in full',
                  text: 'Transfers that arrive short are listed here.',
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}

function Rules() {
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    stockApi
      .settings()
      .then((result) =>
        setItem({
          writeoff_limit: String(result.settings.writeoff_limit),
          warn_days: String(result.settings.warn_days),
        }),
      )
      .catch((failure) => setError(failure.message));
  }, []);
  if (!item) return error ? <ErrorMessage message={error} /> : <PageSkeleton />;
  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await stockApi.saveSettings({
        writeoff_limit: Number(item.writeoff_limit) || 0,
        warn_days: Number(item.warn_days) || 0,
      });
      toast('Saved');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="stack card"
      style={{ gap: 14, maxWidth: 520 }}
      onSubmit={save}
      data-testid="stk-rules"
    >
      <Field
        label="Approve small write-offs and count shortfalls automatically"
        type="number"
        min="0"
        prefix="Rs."
        value={item.writeoff_limit}
        onChange={(event) => setItem({ ...item, writeoff_limit: event.target.value })}
        hint="A write-off, or a stock count that finds fewer items, worth up to this amount does not wait for you. 0 means you approve every one."
        data-testid="stk-limit"
      />
      <Field
        label="Warn about expiry"
        type="number"
        min="1"
        max="365"
        suffix="days before"
        value={item.warn_days}
        onChange={(event) => setItem({ ...item, warn_days: event.target.value })}
        hint="Batches show on the Expiry tab this many days before their date."
        data-testid="stk-warn"
      />
      <ErrorMessage message={error} />
      <Button loading={busy} data-testid="stk-rules-save">
        Save
      </Button>
    </form>
  );
}

export default function AdminStock() {
  const { stock } = useSettings();
  return (
    <>
      <PageHeader
        title="Stock"
        subtitle="Every change to your stock is recorded. Receive deliveries, move stock between places, write off losses and watch expiry dates."
      />
      {!stock && (
        <Callout tone="info" title="Stock tracking is not switched on for this store">
          Turn it on under Branches, or ask your service provider to add warehouses.
        </Callout>
      )}
      {stock && (
        <StockWorkspace
          extraTabs={[
            { value: 'reports', label: 'Reports', render: () => <Reports /> },
            { value: 'rules', label: 'Settings', render: () => <Rules /> },
          ]}
        />
      )}
    </>
  );
}
