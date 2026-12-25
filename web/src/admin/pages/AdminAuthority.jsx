import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection from '../../shared/components/ui/FormSection.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Pagination from '../../shared/components/ui/Pagination.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatDate, formatPrice } from '../../shared/lib/format.js';
import './fbr.css';

const TONE = {
  posted: 'ok',
  pending: 'warn',
  sending: 'warn',
  rejected: 'danger',
  dismissed: 'neutral',
};
const WORD = {
  posted: 'Sent',
  pending: 'Waiting',
  sending: 'Sending',
  rejected: 'Rejected',
  dismissed: 'Dismissed',
};
const TABS = ['invoices', 'setup'];

// The provincial tax authority the till reports to. Which one follows the store's province (PRA, SRB or KPRA).
export default function AdminAuthority() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useTabParam(TABS);
  const [error, setError] = useState('');
  const load = () =>
    adminApi.authority
      .overview()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <PageSkeleton />;
  if (!data.available)
    return (
      <div className="fbr-page" data-testid="authority-page">
        <PageHeader
          title="Tax authority"
          subtitle="Report till sales to the provincial authority."
        />
        <Callout tone="info">
          This store does not report to a provincial authority. It applies to stores that charge
          Punjab, Sindh or Khyber Pakhtunkhwa sales tax.
        </Callout>
      </div>
    );
  const { authority } = data;
  const { stats } = data;
  return (
    <div className="fbr-page" data-testid="authority-page">
      <PageHeader
        title={`${authority.short} invoices`}
        subtitle={`Till sales reported to the ${authority.name}. The invoice number and QR it returns are printed on the receipt.`}
      />
      <ErrorMessage message={error} />
      {!data.enabled && (
        <Callout tone="info" title="Not sending yet" data-testid="authority-off">
          Add the {authority.short} details under Setup and turn reporting on. Until then the till
          sells as usual and nothing is sent.
        </Callout>
      )}
      <div className="fbr-tiles" data-testid="authority-stats">
        <div className="fbr-tile">
          <span>Sent</span>
          <b data-testid="authority-sent">{stats.posted}</b>
          <small>{formatPrice(stats.posted_tax)} tax reported</small>
        </div>
        <div className="fbr-tile">
          <span>Waiting</span>
          <b data-testid="authority-waiting">{stats.pending}</b>
          <small>Tried again automatically</small>
        </div>
        <div className="fbr-tile">
          <span>Rejected</span>
          <b data-testid="authority-rejected">{stats.rejected}</b>
          <small>Need your attention</small>
        </div>
      </div>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'invoices', label: 'Invoices' },
          { value: 'setup', label: 'Setup' },
        ]}
      />
      {tab === 'invoices' ? (
        <Invoices data={data} reload={load} />
      ) : (
        <Setup data={data} reload={load} setData={setData} />
      )}
    </div>
  );
}

const PER = 20;
function Invoices({ data, reload }) {
  const { authority } = data;
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');
  const toast = useToast();
  const run = () =>
    adminApi.authority
      .invoices({ status, page, q: query || undefined, limit: PER })
      .then(setResult)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    setPage(1);
  }, [status, query]);
  useEffect(() => {
    run();
  }, [status, page, query]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn, done) => {
    try {
      const item = await fn();
      toast(done(item));
      setOpen(null);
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
          data-testid="authority-q"
        />
        {data.stats.pending + data.stats.rejected > 0 && (
          <Button
            variant="ghost"
            onClick={() =>
              act(
                adminApi.authority.retryAll,
                (item) => `Tried ${item.tried} invoice${item.tried === 1 ? '' : 's'} again`,
              )
            }
            data-testid="authority-retry-all"
          >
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
            onRowClick={(row) =>
              adminApi.authority
                .invoice(row.id)
                .then(setOpen)
                .catch((failure) => setError(failure.message))
            }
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
                label: `${authority.short} number`,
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
          <>
            <Button variant="ghost" onClick={() => setOpen(null)}>
              Close
            </Button>
            {open?.status === 'rejected' && (
              <Button
                variant="ghost"
                onClick={() =>
                  act(
                    () => adminApi.authority.dismiss(open.id),
                    () => 'Dismissed',
                  )
                }
                data-testid="authority-dismiss"
              >
                Dismiss
              </Button>
            )}
            {open && !['posted', 'dismissed'].includes(open.status) && (
              <Button
                onClick={() =>
                  act(
                    () => adminApi.authority.retry(open.id),
                    (item) =>
                      item.status === 'posted' ? `Sent to ${authority.short}` : 'Tried again',
                  )
                }
                data-testid="authority-retry"
              >
                Send again
              </Button>
            )}
          </>
        }
      >
        {open && (
          <div className="stack" style={{ gap: 10 }} data-testid="authority-detail">
            <div>
              <Badge tone={TONE[open.status]}>{WORD[open.status]}</Badge>{' '}
              {open.invoice_number && <b>{open.invoice_number}</b>}
            </div>
            {open.qr_url && (
              <p className="muted" style={{ wordBreak: 'break-all' }}>
                Verify: {open.qr_url}
              </p>
            )}
            {open.error && (
              <Callout
                tone="danger"
                title={open.error_code ? `${authority.short} error ${open.error_code}` : 'Not sent'}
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
                <h3>What {authority.short} answered</h3>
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

const MODE_WORD = {
  mock: 'Practice',
  sandbox: 'Authority test',
  production: 'Live',
};

function Setup({ data, setData }) {
  const { authority } = data;
  const [error, setError] = useState('');
  const [edit, setEdit] = useState(null);
  const [pct, setPct] = useState(data.pct_code || '');
  const toast = useToast();
  const save = async (body, msg) => {
    setError('');
    try {
      setData(await adminApi.authority.saveSettings(body));
      toast(msg);
    } catch (failure) {
      setError(failure.message);
    }
  };
  const ready = data.outlets.some((outlet) => outlet.pos_id);
  return (
    <div className="stack" style={{ gap: 18 }} data-testid="authority-setup">
      <ErrorMessage message={error} />
      <FormSection
        title="Business"
        description={`Taken from Sales tax. ${authority.short} identifies the business by this registration.`}
      >
        <p data-testid="authority-business">
          {data.business_name || 'No business name'} ·{' '}
          {data.registration_no || 'No registration number'}
        </p>
        {!data.registration_no && (
          <Callout tone="warn">
            Enter the registration number under <Link to="/admin/tax">Sales tax</Link> before
            turning reporting on.
          </Callout>
        )}
      </FormSection>
      <FormSection
        title="Reporting"
        description={`When on, every till sale and refund is sent to ${authority.short}, and the receipt shows its invoice number and QR.`}
      >
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <span>Send till sales to {authority.short}</span>
          <Switch
            checked={data.enabled}
            onChange={(value) =>
              save({ enabled: value }, value ? 'Reporting is on' : 'Reporting is off')
            }
            label={`Send till sales to ${authority.short}`}
          />
        </div>
        <Segmented
          value={data.mode}
          onChange={(value) => save({ mode: value }, `Mode: ${MODE_WORD[value]}`)}
          options={Object.entries(MODE_WORD).map(([value, label]) => ({ value, label }))}
        />
        <p className="muted">
          {data.mode === 'mock'
            ? 'Practice: nothing leaves the store. A built-in test authority answers, so you can see the receipt and the flow.'
            : data.mode === 'sandbox'
              ? `Sends to ${authority.short}'s test service with your test credentials. These invoices do not count.`
              : `Sends real invoices to ${authority.short}.`}
        </p>
        {data.mode === 'mock' && (
          <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
            <span>Pretend the authority cannot be reached</span>
            <Switch
              checked={data.mock_down}
              onChange={(value) =>
                save({ mock_down: value }, value ? 'Practice authority is down' : 'Back up')
              }
              label="Pretend the authority cannot be reached"
            />
          </div>
        )}
        {authority.needs_pct && (
          <div className="row" style={{ gap: 8, alignItems: 'end' }}>
            <Field
              label="PCT code for the items you sell"
              help="8 digits from the 2nd Schedule of the Punjab Sales Tax on Services Act, e.g. 9801.1000"
              value={pct}
              onChange={(event) => setPct(event.target.value)}
              data-testid="authority-pct"
            />
            <Button
              variant="ghost"
              disabled={pct === (data.pct_code || '')}
              onClick={() => save({ pct_code: pct }, 'Saved')}
              data-testid="authority-pct-save"
            >
              Save
            </Button>
          </div>
        )}
      </FormSection>
      <FormSection
        title={`${authority.short} details`}
        description={`Enter what ${authority.short} issued when you registered the point of sale. A branch with its own details uses them; the others use the store default.`}
      >
        <DataTable
          rows={data.outlets}
          empty="No branches"
          onRowClick={setEdit}
          columns={[
            { key: 'name', label: 'Outlet', primary: true, render: (object) => object.name },
            { key: 'pos_id', label: 'POS ID', render: (object) => object.pos_id || '—' },
            {
              key: 'cred',
              label: 'Credentials',
              render: (object) => (
                <>
                  <Badge tone={object.sandbox.set ? 'ok' : 'neutral'}>
                    Test {object.sandbox.set ? 'saved' : 'not set'}
                  </Badge>{' '}
                  <Badge tone={object.production.set ? 'ok' : 'neutral'}>
                    Live {object.production.set ? 'saved' : 'not set'}
                  </Badge>
                </>
              ),
            },
          ]}
        />
        {!ready && data.mode !== 'mock' && (
          <Callout tone="warn">
            Add the store default's POS ID and {authority.secret_label.toLowerCase()} to send for
            real.
          </Callout>
        )}
      </FormSection>
      <OutletSheet
        a={authority}
        outlet={edit}
        onClose={() => setEdit(null)}
        onSaved={(values) => {
          setData(values);
          setEdit(null);
          toast('Saved');
        }}
      />
    </div>
  );
}

function OutletSheet({ a: value, outlet, onClose, onSaved }) {
  const [item, setItem] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (outlet)
      setItem({
        pos_id: outlet.pos_id,
        username: outlet.username,
        secret_sandbox: '',
        secret_production: '',
      });
    setError('');
  }, [outlet]);
  const set = (key) => (event) => setItem({ ...item, [key]: event.target.value });
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const body = { pos_id: item.pos_id, username: item.username };
      if (item.secret_sandbox) body.secret_sandbox = item.secret_sandbox;
      if (item.secret_production) body.secret_production = item.secret_production;
      onSaved(await adminApi.authority.saveOutlet(outlet.branch_id || 'default', body));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const keep = (text) =>
    text.set ? `Saved ${text.hint}. Leave empty to keep it.` : 'Not saved yet';
  return (
    <Sheet
      open={!!outlet}
      onClose={onClose}
      variant="drawer"
      title={outlet ? `${value.short} details: ${outlet.name}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={go} disabled={busy} data-testid="authority-outlet-save">
            Save
          </Button>
        </>
      }
    >
      {outlet && (
        <div className="stack" style={{ gap: 12 }} data-testid="authority-outlet-form">
          <ErrorMessage message={error} />
          <p className="muted">{value.secret_help}</p>
          <Field
            label="POS ID"
            help={value.pos_help}
            value={item.pos_id || ''}
            onChange={set('pos_id')}
            data-testid="authority-pos-id"
          />
          {value.needs_username && (
            <Field
              label="POS user name"
              value={item.username || ''}
              onChange={set('username')}
              data-testid="authority-username"
            />
          )}
          <Field
            label={`${value.secret_label} (test)`}
            type="password"
            autoComplete="off"
            help={keep(outlet.sandbox)}
            value={item.secret_sandbox || ''}
            onChange={set('secret_sandbox')}
            data-testid="authority-secret-sandbox"
          />
          <Field
            label={`${value.secret_label} (live)`}
            type="password"
            autoComplete="off"
            help={keep(outlet.production)}
            value={item.secret_production || ''}
            onChange={set('secret_production')}
            data-testid="authority-secret-production"
          />
        </div>
      )}
    </Sheet>
  );
}
