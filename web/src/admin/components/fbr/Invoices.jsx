// The FBR invoices tab: what was sent, what is waiting, and what was rejected.
import { useEffect, useState } from 'react';
import { adminApi } from '../../api/adminApi.js';
import DataTable from '../DataTable.jsx';
import Badge from '../ui/Badge.jsx';
import Callout from '../../../shared/components/ui/Callout.jsx';
import Button from '../../../shared/components/ui/Button.jsx';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage, PageSkeleton } from '../../../shared/components/ui/Feedback.jsx';
import Pagination from '../../../shared/components/ui/Pagination.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import { formatDate, formatPrice } from '../../../shared/lib/format.js';
import { TONE, WORD } from './shared.js';

const PER = 20;

export function Invoices({ stats, reload }) {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');
  const toast = useToast();
  const run = () =>
    adminApi.fbr
      .invoices({ status, page, q: query || undefined, limit: PER })
      .then(setResult)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    setPage(1);
  }, [status, query]);
  useEffect(() => {
    run();
  }, [status, page, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = async (row) => {
    try {
      setOpen((await adminApi.fbr.invoice(row.id)).invoice);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const retry = async (id) => {
    try {
      const currentRetry = await adminApi.fbr.retry(id);
      toast(currentRetry.invoice.status === 'posted' ? 'Sent to FBR' : 'Tried again');
      setOpen(null);
      run();
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const retryAll = async () => {
    try {
      const currentRetryAll = await adminApi.fbr.retryAll();
      toast(
        `Tried ${currentRetryAll.tried ?? 0} invoice${currentRetryAll.tried === 1 ? '' : 's'} again`,
      );
      run();
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <Select
          label="Show"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All invoices' },
            { value: 'posted', label: 'Sent' },
            { value: 'pending', label: 'Waiting' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />
        <Field
          label="Sale or invoice number"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          data-testid="fbr-q"
        />
        {stats.pending + stats.rejected > 0 && (
          <Button variant="ghost" onClick={retryAll} data-testid="fbr-retry-all">
            Send all waiting again
          </Button>
        )}
      </div>
      <ErrorMessage message={error} />
      {!result ? (
        <PageSkeleton />
      ) : (
        <>
          <DataTable
            rows={result.items}
            empty="No invoices yet. They appear when the till sells."
            onRowClick={show}
            columns={[
              {
                key: 'order_number',
                label: 'Sale',
                primary: true,
                render: (index) => (
                  <>
                    {index.order_number}
                    {index.kind === 'note' && <span className="muted"> · credit note</span>}
                    <br />
                    <span className="muted">{index.branch_name || ''}</span>
                  </>
                ),
              },
              {
                key: 'status',
                label: 'Status',
                render: (index) => (
                  <Badge tone={TONE[index.status]}>
                    {WORD[index.status]}
                    {index.env === 'mock' ? ' (practice)' : ''}
                  </Badge>
                ),
              },
              {
                key: 'invoice_number',
                label: 'FBR number',
                render: (index) => index.invoice_number || '—',
              },
              {
                key: 'tax',
                label: 'Tax',
                align: 'right',
                render: (index) => formatPrice(index.tax),
              },
              {
                key: 'total',
                label: 'Total',
                align: 'right',
                render: (index) => formatPrice(index.total),
              },
              { key: 'created_at', label: 'When', render: (index) => formatDate(index.created_at) },
            ]}
          />
          <Pagination page={page} total={result.total} limit={PER} onChange={setPage} />
        </>
      )}
      <Sheet
        open={!!open}
        onClose={() => setOpen(null)}
        variant="drawer"
        title="Invoice"
        footer={
          open && open.status !== 'posted' ? (
            <>
              <Button variant="ghost" onClick={() => setOpen(null)}>
                Close
              </Button>
              <Button onClick={() => retry(open.id)} data-testid="fbr-retry">
                Send again
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setOpen(null)}>
              Close
            </Button>
          )
        }
      >
        {open && (
          <div className="stack" style={{ gap: 10 }} data-testid="fbr-detail">
            <div>
              <Badge tone={TONE[open.status]}>{WORD[open.status]}</Badge>{' '}
              {open.invoice_number && <b>{open.invoice_number}</b>}
            </div>
            {open.error && (
              <Callout
                tone="danger"
                title={open.error_code ? `FBR error ${open.error_code}` : 'Not sent'}
              >
                {open.error}
              </Callout>
            )}
            {open.status === 'pending' && open.next_try_at && (
              <p className="muted">
                Next automatic try: {formatDate(open.next_try_at)} (tried {open.attempts} time
                {open.attempts === 1 ? '' : 's'}).
              </p>
            )}
            <h3>What was sent</h3>
            <pre className="muted" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
              {JSON.stringify(open.request, null, 2)}
            </pre>
            {open.response && (
              <>
                <h3>What FBR answered</h3>
                <pre className="muted" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
                  {JSON.stringify(open.response, null, 2)}
                </pre>
              </>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
