import { useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import FormSection, { MoreDetails, withDetails } from '../../shared/components/ui/FormSection.jsx';
import SaveBar from '../../shared/components/ui/SaveBar.jsx';
import Toolbar from '../components/ui/Toolbar.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, FormSkeleton, TableSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Pagination from '../../shared/components/ui/Pagination.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useDebounce } from '../../shared/hooks/useDebounce.js';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { formatDate, formatPrice } from '../../shared/lib/format.js';
import './loyalty.css';

const TABS = ['rules', 'members'];
const FIELDS = [
  'earn_spend',
  'redeem_points',
  'redeem_value',
  'min_redeem',
  'max_pct',
  'expire_months',
];

export default function AdminLoyalty() {
  const [tab, setTab] = useTabParam(TABS);
  return (
    <div className="stack" style={{ gap: 16 }} data-testid="loyalty-page">
      <PageHeader
        title="Loyalty"
        subtitle="Customers earn points on what they buy and spend them as a discount, online and at the till."
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'rules', label: 'Rules' },
          { value: 'members', label: 'Members' },
        ]}
      />
      {tab === 'rules' ? <Rules /> : <Members />}
    </div>
  );
}

function RulesBody() {
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    adminApi.loyalty
      .config()
      .then((result) => {
        setCfg(result.config);
        setSaved(result.config);
      })
      .catch((failure) => setError(failure.message));
  }, []);
  if (!cfg) return error ? <ErrorMessage message={error} /> : <FormSkeleton />;
  const set = (key) => (event) => setCfg({ ...cfg, [key]: event.target.value });
  const dirty = JSON.stringify(cfg) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const body = { ...cfg };
      for (const field of FIELDS) body[field] = Number(body[field]);
      const currentSave = await adminApi.loyalty.save(body);
      setCfg(currentSave.config);
      setSaved(currentSave.config);
      toast('Loyalty rules saved');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const callback = (key) => Number(cfg[key]) || 0;
  const example = callback('earn_spend') > 0 && callback('redeem_points') > 0;
  return (
    <div className="stack" style={{ gap: 18 }}>
      <ErrorMessage message={error} />
      <FormSection
        title="Loyalty points"
        description="Switch points on for the online shop and for the till. Customers see their balance in their account."
      >
        <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
          <span>{cfg.enabled ? 'Points are on' : 'Points are off'}</span>
          <Switch
            checked={!!cfg.enabled}
            onChange={(value) => setCfg({ ...cfg, enabled: value })}
            label="Loyalty points"
          />
        </div>
      </FormSection>
      <FormSection
        title="Earning"
        description="Points are earned on what the customer pays for goods. Delivery fees and the FBR fee do not earn points."
      >
        <Field
          label="Rupees spent for 1 point"
          type="number"
          min="1"
          inputMode="numeric"
          value={cfg.earn_spend}
          onChange={set('earn_spend')}
          data-testid="loy-earn"
        />
        {example && (
          <p className="muted">
            A bill of {formatPrice(callback('earn_spend') * 20)} earns 20 points.
          </p>
        )}
      </FormSection>
      <MoreDetails hint="Optional. Points work without these." />
      <FormSection
        optional
        title="Spending"
        summary={
          cfg.redeem_points
            ? `${cfg.redeem_points} points = ${formatPrice(cfg.redeem_value)}`
            : 'Not set'
        }
        description="Points work like a discount at the website checkout and at the till."
      >
        <div className="row" style={{ gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
          <Field
            label="Points"
            type="number"
            min="1"
            inputMode="numeric"
            value={cfg.redeem_points}
            onChange={set('redeem_points')}
            data-testid="loy-points"
          />
          <Field
            label="Are worth (Rs. off)"
            type="number"
            min="1"
            inputMode="numeric"
            value={cfg.redeem_value}
            onChange={set('redeem_value')}
            data-testid="loy-value"
          />
        </div>
        <div className="row" style={{ gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
          <Field
            label="Fewest points to use"
            type="number"
            min="1"
            inputMode="numeric"
            value={cfg.min_redeem}
            onChange={set('min_redeem')}
            data-testid="loy-min"
          />
          <Field
            label="Most of a bill points can pay (%)"
            type="number"
            min="1"
            max="100"
            inputMode="numeric"
            value={cfg.max_pct}
            onChange={set('max_pct')}
            data-testid="loy-max"
          />
        </div>
      </FormSection>
      <FormSection
        optional
        title="Expiry"
        summary={
          Number(cfg.expire_months) > 0
            ? `After ${cfg.expire_months} months`
            : 'Points never expire'
        }
        description="Points disappear when a customer has not bought anything for this long. Leave at 0 to keep points forever."
      >
        <Field
          label="Months without a purchase"
          type="number"
          min="0"
          max="120"
          inputMode="numeric"
          value={cfg.expire_months}
          onChange={set('expire_months')}
          data-testid="loy-expire"
        />
      </FormSection>
      <Callout tone="tip">
        Cancelled orders and refunds take their points back: points earned are removed and points
        that were spent are returned. At the till, a customer is found by phone number and is
        registered the first time they buy.
      </Callout>
      <SaveBar dirty={dirty} busy={busy} onSave={save} onCancel={() => setCfg(saved)} />
    </div>
  );
}

const Rules = withDetails(RulesBody);

function Members() {
  const [query, setQuery] = useState('');
  const dq = useDebounce(query, 300);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null); // member id
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setPage(1);
  }, [dq]);
  useEffect(() => {
    adminApi.loyalty
      .members({ q: dq, page })
      .then(setData)
      .catch((failure) => setError(failure.message));
  }, [dq, page, tick]);
  const cols = [
    {
      key: 'name',
      label: 'Customer',
      primary: true,
      render: (customer) => (
        <>
          <b>{customer.name}</b>
          <br />
          <span className="muted">{customer.phone || 'No phone number'}</span>
        </>
      ),
    },
    {
      key: 'balance',
      label: 'Points',
      align: 'right',
      render: (match) => <b>{match.balance}</b>,
    },
    {
      key: 'has_account',
      label: 'Account',
      render: (match) =>
        match.has_account ? <Badge tone="ok">Website account</Badge> : 'Till only',
    },
    {
      key: 'last_activity',
      label: 'Last activity',
      render: (match) => formatDate(match.last_activity),
    },
  ];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Toolbar
        value={query}
        onSearch={setQuery}
        placeholder="Search by name or phone…"
        summary={
          data
            ? `${data.members} member${data.members === 1 ? '' : 's'} hold${data.members === 1 ? 's' : ''} ${data.points_outstanding} points`
            : ''
        }
      />
      <ErrorMessage message={error} />
      {!data ? (
        <TableSkeleton />
      ) : (
        <DataTable
          columns={cols}
          rows={data.items}
          onRowClick={(match) => setOpen(match.id)}
          empty={{
            icon: 'users',
            title: 'No members yet',
            text: 'Customers appear here after their first purchase while points are on.',
          }}
        />
      )}
      {data && <Pagination page={page} total={data.total} limit={25} onChange={setPage} />}
      <MemberSheet
        id={open}
        onClose={() => setOpen(null)}
        onChanged={() => setTick((previousTick) => previousTick + 1)}
      />
    </div>
  );
}

function MemberSheet({ id, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [pts, setPts] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    setData(null);
    setError('');
    setPts('');
    setNote('');
    if (id)
      adminApi.loyalty
        .member(id)
        .then(setData)
        .catch((failure) => setError(failure.message));
  }, [id]);
  const adjust = async () => {
    setBusy(true);
    setError('');
    try {
      setData(await adminApi.loyalty.adjust(id, { points: Number(pts), note }));
      setPts('');
      setNote('');
      toast('Points changed');
      onChanged();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={!!id} onClose={onClose} variant="drawer" title={data?.member?.name || 'Member'}>
      <ErrorMessage message={error} />
      {!data ? (
        <FormSkeleton fields={3} />
      ) : (
        <div className="stack" style={{ gap: 16 }} data-testid="loy-member">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">{data.member.phone || 'No phone number'}</span>
            <b data-testid="loy-balance">{data.member.balance} points</b>
          </div>
          <section className="stack" style={{ gap: 10 }}>
            <h3>Add or remove points</h3>
            <Field
              label="Points (use a minus to remove)"
              type="number"
              inputMode="numeric"
              value={pts}
              onChange={(event) => setPts(event.target.value)}
              data-testid="loy-adj-points"
            />
            <Field
              label="Why"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              data-testid="loy-adj-note"
            />
            <div>
              <Button
                size="sm"
                loading={busy}
                disabled={!pts || !note.trim()}
                onClick={adjust}
                data-testid="loy-adj-save"
              >
                Save
              </Button>
            </div>
          </section>
          <section className="stack" style={{ gap: 8 }}>
            <h3>History</h3>
            {data.history.length === 0 ? (
              <p className="muted">Nothing yet.</p>
            ) : (
              <ul className="loy-events" data-testid="loy-history">
                {data.history.map((item) => (
                  <li
                    key={item.id}
                    className="row"
                    style={{ justifyContent: 'space-between', gap: 10 }}
                  >
                    <span>
                      {item.label}
                      {item.order_number ? ` · ${item.order_number}` : ''}
                      {item.note ? ` · ${item.note}` : ''}
                      <br />
                      <span className="muted">
                        {formatDate(item.at)}
                        {item.by ? ` · ${item.by}` : ''}
                      </span>
                    </span>
                    <b className={item.points < 0 ? 'loy-neg' : ''}>
                      {item.points > 0 ? `+${item.points}` : item.points}
                    </b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Sheet>
  );
}
