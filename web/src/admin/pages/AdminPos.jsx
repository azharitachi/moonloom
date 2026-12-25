import { useEffect, useState } from 'react';
import useTabParam from '../../shared/hooks/useTabParam.js';
import { adminApi } from '../api/adminApi.js';
import DataTable from '../components/DataTable.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Badge from '../components/ui/Badge.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { useConfirm } from '../../shared/components/ui/Confirm.jsx';
import Pagination from '../../shared/components/ui/Pagination.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { ErrorMessage, PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Segmented from '../../shared/components/ui/Segmented.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { formatDate, formatPrice } from '../../shared/lib/format.js';
import '../components/pos/pos.css';
import { isoDate } from '../lib/dates.js';
import { PAPERS } from '../components/pos/PosSales.jsx';

const today = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return isoDate(date);
};

const POS_TABS = ['report', 'cashiers', 'discounts', 'settings'];

export default function AdminPos() {
  const [data, setData] = useState(null);
  const [branches, setBranches] = useState([]);
  const [tab, setTab] = useTabParam(POS_TABS);
  const [error, setError] = useState('');
  const load = () =>
    adminApi.pos
      .list()
      .then(setData)
      .catch((failure) => setError(failure.message));
  useEffect(() => {
    load();
    adminApi.branches
      .list()
      .then((result) => setBranches(result.items || []))
      .catch(() => {});
  }, []);
  if (!data) return error ? <ErrorMessage message={error} /> : <PageSkeleton />;
  if (!data.enabled)
    return (
      <>
        <PageHeader
          title="Till (POS)"
          subtitle="Sell at the counter and see what each till took."
        />
        <Callout tone="info" title="The till is not switched on for this store">
          {data.branches
            ? 'Ask your service provider to turn on the till.'
            : 'The till needs Branches. Ask your service provider to turn on both.'}
        </Callout>
      </>
    );
  return (
    <>
      <PageHeader
        title="Till (POS)"
        subtitle="Cashiers sign in at /pos. They see the till and nothing else."
      />
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'report', label: 'Takings' },
          { value: 'cashiers', label: 'Cashiers' },
          { value: 'discounts', label: 'Discounts' },
          { value: 'settings', label: 'Receipt & PIN' },
        ]}
      />
      <div style={{ marginTop: 14 }}>
        {tab === 'report' && <Report branches={branches} />}
        {tab === 'cashiers' && <Cashiers data={data} branches={branches} reload={load} />}
        {tab === 'discounts' && <Discounts settings={data.settings} reload={load} />}
        {tab === 'settings' && <Settings settings={data.settings} reload={load} />}
      </div>
    </>
  );
}

const PER = 15; // rows per page in the takings tables
function Report({ branches }) {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [branch, setBranch] = useState('');
  const [result, setResult] = useState(null);
  const [shiftPage, setShiftPage] = useState(1);
  const [dayPage, setDayPage] = useState(1);
  const [cashierPage, setCashierPage] = useState(1);
  const [error, setError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const [closing, setClosing] = useState(null);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const run = () => {
    setError('');
    adminApi.pos
      .report({
        from,
        to,
        branch: branch || undefined,
        shift_page: shiftPage,
        tz: -new Date().getTimezoneOffset(),
      })
      .then(setResult)
      .catch((failure) => {
        setResult(null);
        setError(failure.message);
      });
  };
  useEffect(() => {
    setShiftPage(1);
    setDayPage(1);
    setCashierPage(1);
  }, [from, to, branch]);
  useEffect(() => {
    run();
  }, [from, to, branch, shiftPage]); // eslint-disable-line react-hooks/exhaustive-deps
  const forceClose = async () => {
    try {
      await adminApi.pos.closeShift(closing.id, {
        countedCash: Math.floor(Number(counted) || 0),
        note: note.trim() || 'Closed by the owner',
      });
      toast('Shift closed');
      setClosing(null);
      run();
    } catch (failure) {
      setError(failure.message);
    }
  };
  void confirm;
  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <Field
          label="From"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
        />
        <Field label="To" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        <Select
          label="Branch"
          value={branch}
          onChange={setBranch}
          options={[
            { value: '', label: 'All branches' },
            ...branches.map((currentBranch) => ({
              value: currentBranch.id,
              label: currentBranch.name,
            })),
          ]}
        />
      </div>
      <ErrorMessage message={error} />
      {!result ? (
        !error && <PageSkeleton />
      ) : (
        <>
          {result.open_shifts > 0 && (
            <Callout
              tone="warn"
              title={`${result.open_shifts} shift${result.open_shifts === 1 ? ' is' : 's are'} still open`}
            >
              Close them below if a cashier left without closing.
            </Callout>
          )}
          <div className="rep-tiles" data-testid="pos-report">
            <div className="rep-tile big">
              <span>Net takings</span>
              <b data-testid="rep-net">{formatPrice(result.totals.net)}</b>
              <small>after refunds</small>
            </div>
            <div className="rep-tile">
              <span>Sales</span>
              <b>{result.totals.sales_count}</b>
              <small data-testid="rep-gross">{formatPrice(result.totals.gross)} taken</small>
            </div>
            <div className="rep-tile">
              <span>Refunds</span>
              <b>{result.totals.refunds_count}</b>
              <small data-testid="rep-refunds">−{formatPrice(result.totals.refunds)}</small>
            </div>
            <div className="rep-tile">
              <span>Average sale</span>
              <b>{formatPrice(result.totals.average_sale)}</b>
            </div>
          </div>
          <div className="rep-methods">
            {[
              ['cash', 'Cash'],
              ['card', 'Card'],
              ['wallet', 'Wallet'],
            ].map(([key, line]) => (
              <div key={key}>
                <span>{line}</span>
                <b>{formatPrice(result.totals.by_method[key])}</b>
                {result.totals.refunds_by_method[key] > 0 && (
                  <small>−{formatPrice(result.totals.refunds_by_method[key])} refunded</small>
                )}
              </div>
            ))}
          </div>
          <h3>By day</h3>
          <DataTable
            rows={result.days.slice((dayPage - 1) * PER, dayPage * PER)}
            empty="No sales in this period."
            columns={[
              { key: 'day', label: 'Day', primary: true },
              { key: 'sales_count', label: 'Sales', align: 'right' },
              {
                key: 'gross',
                label: 'Taken',
                align: 'right',
                render: (data) => formatPrice(data.gross),
              },
              {
                key: 'refunds',
                label: 'Refunded',
                align: 'right',
                render: (data) => formatPrice(data.refunds),
              },
              { key: 'net', label: 'Net', align: 'right', render: (data) => formatPrice(data.net) },
            ]}
          />
          <Pagination page={dayPage} total={result.days.length} limit={PER} onChange={setDayPage} />
          <h3>By cashier</h3>
          <DataTable
            rows={result.cashiers.slice((cashierPage - 1) * PER, cashierPage * PER)}
            empty="No cashier sold anything."
            columns={[
              { key: 'cashier_name', label: 'Cashier', primary: true },
              { key: 'sales_count', label: 'Sales', align: 'right' },
              {
                key: 'gross',
                label: 'Taken',
                align: 'right',
                render: (data) => formatPrice(data.gross),
              },
              {
                key: 'refunds',
                label: 'Refunded',
                align: 'right',
                render: (data) => formatPrice(data.refunds),
              },
              { key: 'net', label: 'Net', align: 'right', render: (data) => formatPrice(data.net) },
            ]}
          />
          <Pagination
            page={cashierPage}
            total={result.cashiers.length}
            limit={PER}
            onChange={setCashierPage}
          />
          <h3>Shifts</h3>
          <DataTable
            rows={result.shifts}
            empty="No shifts in this period."
            columns={[
              {
                key: 'cashier_name',
                label: 'Cashier',
                primary: true,
                render: (text) => (
                  <>
                    {text.cashier_name}
                    <br />
                    <span className="muted">{text.branch_name}</span>
                  </>
                ),
              },
              { key: 'opened_at', label: 'Opened', render: (text) => formatDate(text.opened_at) },
              {
                key: 'sales_total',
                label: 'Sales',
                align: 'right',
                render: (text) => formatPrice(text.sales_total),
              },
              {
                key: 'expected_cash',
                label: 'Expected cash',
                align: 'right',
                render: (text) => formatPrice(text.expected_cash),
              },
              {
                key: 'difference',
                label: 'Counted',
                align: 'right',
                render: (done) =>
                  done.status === 'open'
                    ? '—'
                    : done.difference === 0
                      ? 'Matches'
                      : `${done.difference > 0 ? '+' : '−'}${formatPrice(Math.abs(done.difference))}`,
              },
              {
                key: 'status',
                label: 'Status',
                render: (live) =>
                  live.status === 'open' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setClosing(live);
                        setCounted(String(live.expected_cash));
                        setNote('');
                      }}
                      data-testid="force-close"
                    >
                      Close
                    </Button>
                  ) : (
                    <Badge tone="neutral">Closed</Badge>
                  ),
              },
            ]}
          />
          <Pagination
            page={result.shifts_page}
            total={result.shifts_total}
            limit={result.shifts_per_page}
            onChange={setShiftPage}
          />
        </>
      )}
      <Sheet
        open={!!closing}
        onClose={() => setClosing(null)}
        variant="drawer"
        title="Close this shift"
        footer={
          <>
            <Button variant="ghost" onClick={() => setClosing(null)}>
              Cancel
            </Button>
            <Button onClick={forceClose} data-testid="confirm-force-close">
              Close shift
            </Button>
          </>
        }
      >
        {closing && (
          <>
            <p>
              {closing.cashier_name} at {closing.branch_name}. Cash expected:{' '}
              {formatPrice(closing.expected_cash)}.
            </p>
            <Field
              label="Cash counted"
              type="number"
              min="0"
              value={counted}
              onChange={(event) => setCounted(event.target.value)}
            />
            <Field
              label="Note (needed if it does not match)"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={300}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}

const EMPTY = {
  name: '',
  email: '',
  phone: '',
  password: '',
  branchId: '',
  maxDiscountPct: '0',
  canRefund: false,
};
function Cashiers({ data, branches, reload }) {
  const [form, setForm] = useState(null); // null closed · {} new · {id,...} edit
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState(null);
  const toast = useToast();
  const confirm = useConfirm();
  const full = data.limit > 0 && data.used >= data.limit;
  const set = (key, value) => setForm({ ...form, [key]: value });
  const open = (item) => {
    setError('');
    setForm(
      item
        ? {
            id: item.id,
            name: item.name,
            email: item.email,
            phone: item.phone || '',
            branchId: item.branch_id,
            maxDiscountPct: String(item.max_discount_pct),
            canRefund: item.can_refund,
          }
        : { ...EMPTY, branchId: branches[0]?.id || '' },
    );
  };
  const save = async () => {
    setBusy(true);
    setError('');
    const body = {
      name: form.name,
      phone: form.phone || undefined,
      branchId: form.branchId,
      maxDiscountPct: Math.floor(Number(form.maxDiscountPct) || 0),
      canRefund: form.canRefund,
    };
    try {
      if (form.id) await adminApi.pos.updateCashier(form.id, body);
      else await adminApi.pos.addCashier({ ...body, email: form.email, password: form.password });
      toast('Cashier saved');
      setForm(null);
      reload();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (place) => {
    if (
      !(await confirm({
        title: `Remove ${place.name}?`,
        text: 'They can no longer sign in. Their past sales stay in the reports.',
        confirmLabel: 'Remove cashier',
        danger: true,
      }))
    )
      return;
    try {
      await adminApi.pos.removeCashier(place.id);
      toast('Cashier removed');
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const savePw = async () => {
    try {
      await adminApi.pos.cashierPassword(pw.id, pw.password);
      toast('Password changed');
      setPw(null);
    } catch (failure) {
      setError(failure.message);
    }
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="row between" style={{ alignItems: 'center' }}>
        <span className="muted">
          {data.used}
          {data.limit > 0 ? ` of ${data.limit}` : ''} cashier{data.used === 1 ? '' : 's'}
        </span>
        <Button
          disabled={full || !branches.length}
          onClick={() => open(null)}
          data-testid="add-cashier"
        >
          Add cashier
        </Button>
      </div>
      {full && (
        <Callout tone="info" title="You have reached your cashier limit">
          Contact support to add more.
        </Callout>
      )}
      <ErrorMessage message={!form ? error : ''} />
      <DataTable
        rows={data.cashiers}
        empty="No cashiers yet."
        onRowClick={open}
        columns={[
          {
            key: 'name',
            label: 'Cashier',
            primary: true,
            render: (who) => (
              <>
                {who.name}
                <br />
                <span className="muted">{who.email}</span>
              </>
            ),
          },
          { key: 'branch_name', label: 'Branch' },
          {
            key: 'max_discount_pct',
            label: 'Own discount up to',
            align: 'right',
            render: (item) => `${item.max_discount_pct}%`,
          },
          {
            key: 'can_refund',
            label: 'Refunds',
            render: (item) => (item.can_refund ? 'Allowed' : 'Needs PIN'),
          },
        ]}
      />
      <Sheet
        open={!!form}
        onClose={() => setForm(null)}
        variant="drawer"
        title={form?.id ? 'Edit cashier' : 'Add cashier'}
        footer={
          <>
            {form?.id && (
              <Button
                variant="ghost"
                onClick={() => {
                  setPw({ id: form.id, password: '' });
                }}
              >
                New password
              </Button>
            )}
            {form?.id && (
              <Button
                variant="ghost"
                onClick={() => {
                  const item = data.cashiers.find((cashier) => cashier.id === form.id);
                  setForm(null);
                  remove(item);
                }}
              >
                Remove
              </Button>
            )}
            <Button loading={busy} onClick={save} data-testid="save-cashier">
              Save
            </Button>
          </>
        }
      >
        {form && (
          <div className="form-grid">
            <Field
              label="Name"
              value={form.name}
              onChange={(event) => set('name', event.target.value)}
              maxLength={80}
            />
            <Field
              label="Email (they sign in with this)"
              type="email"
              value={form.email}
              disabled={!!form.id}
              onChange={(event) => set('email', event.target.value)}
            />
            <Field
              label="Phone"
              optional
              phone
              value={form.phone}
              onChange={(event) => set('phone', event.target.value)}
            />
            {!form.id && (
              <Field
                label="Password"
                type="password"
                value={form.password}
                onChange={(event) => set('password', event.target.value)}
                hint="At least 8 characters"
              />
            )}
            <Field label="Works at">
              <Select
                label="Works at"
                value={form.branchId}
                onChange={(value) => set('branchId', value)}
                options={branches.map((branch) => ({ value: branch.id, label: branch.name }))}
              />
            </Field>
            <Field
              label="Discount they can give without the PIN"
              type="number"
              min="0"
              max="100"
              suffix="%"
              value={form.maxDiscountPct}
              onChange={(event) => set('maxDiscountPct', event.target.value)}
            />
            <div className="row between">
              <span>Can refund without the PIN</span>
              <Switch
                checked={form.canRefund}
                onChange={(value) => set('canRefund', value)}
                label="Can refund"
              />
            </div>
            <ErrorMessage message={error} />
          </div>
        )}
      </Sheet>
      <Sheet
        open={!!pw}
        onClose={() => setPw(null)}
        variant="drawer"
        title="New password"
        footer={<Button onClick={savePw}>Change password</Button>}
      >
        <div className="form-grid">
          {pw && (
            <Field
              label="New password"
              type="password"
              value={pw.password}
              onChange={(event) => setPw({ ...pw, password: event.target.value })}
              hint="At least 8 characters"
            />
          )}
          <ErrorMessage message={pw ? error : ''} />
        </div>
      </Sheet>
    </div>
  );
}

function Settings({ settings, reload }) {
  const [text, setText] = useState({
    paper: settings.paper,
    header: settings.receipt_header,
    footer: settings.receipt_footer,
    pin: '',
  });
  const [error, setError] = useState('');
  const toast = useToast();
  const confirm = useConfirm();
  const send = async (extra = {}) => {
    setError('');
    try {
      await adminApi.pos.saveSettings({
        paper: text.paper,
        receipt_header: text.header,
        receipt_footer: text.footer,
        managerPin: text.pin || undefined,
        ...extra,
      });
      toast('Saved');
      setText((previous) => ({ ...previous, pin: '' }));
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const clear = async () => {
    if (
      await confirm({
        title: 'Remove the manager PIN?',
        text: 'Discounts above a cashier’s limit and refunds that need approval will be refused until you set a new PIN.',
        confirmLabel: 'Remove PIN',
        danger: true,
      })
    )
      send({ clearPin: true, managerPin: undefined });
  };
  return (
    <div className="stack" style={{ gap: 12, maxWidth: 520 }}>
      <Field label="Receipt paper">
        <Select
          label="Receipt paper"
          value={text.paper}
          onChange={(value) => setText({ ...text, paper: value })}
          options={PAPERS}
        />
      </Field>
      <Field
        label="Top of the receipt"
        optional
        value={text.header}
        onChange={(event) => setText({ ...text, header: event.target.value })}
        maxLength={300}
        hint="Shop name, tax number…"
      />
      <Field
        label="Bottom of the receipt"
        optional
        value={text.footer}
        onChange={(event) => setText({ ...text, footer: event.target.value })}
        maxLength={300}
        hint="Return policy, thank-you…"
      />
      <Field
        label={settings.has_pin ? 'Change manager PIN' : 'Manager PIN'}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        value={text.pin}
        onChange={(event) => setText({ ...text, pin: event.target.value })}
        hint="4 to 8 digits. The manager types it on the till to approve a big discount or a refund."
        data-testid="manager-pin"
      />
      <ErrorMessage message={error} />
      <div className="row" style={{ gap: 8 }}>
        <Button onClick={() => send()} data-testid="save-pos-settings">
          Save
        </Button>
        {settings.has_pin && (
          <Button variant="ghost" onClick={clear}>
            Remove PIN
          </Button>
        )}
      </div>
    </div>
  );
}

// How much the till may take off a bill: a store-wide maximum, and products with their own (smaller, or no) limit.
function Discounts({ settings, reload }) {
  const [max, setMax] = useState(String(settings.max_discount_pct ?? 100));
  const [rules, setRules] = useState(null);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState([]);
  const [error, setError] = useState('');
  const toast = useToast();
  useEffect(() => {
    adminApi.pos
      .discountRules()
      .then((result) => setRules(result.rules))
      .catch((failure) => setError(failure.message));
  }, []);
  useEffect(() => {
    if (term.trim().length < 2) {
      setFound([]);
      return undefined;
    }
    let live = true;
    const timer = setTimeout(
      () =>
        adminApi.pos
          .searchRuleProducts(term.trim())
          .then((result) => live && setFound(result.items))
          .catch(() => {}),
      200,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term]);
  const saveMax = async () => {
    setError('');
    try {
      await adminApi.pos.saveSettings({ max_discount_pct: Number(max) });
      toast('Saved');
      reload();
    } catch (failure) {
      setError(failure.message);
    }
  };
  const setRule = async (productId, pct) => {
    setError('');
    try {
      const result = await adminApi.pos.setDiscountRule(productId, pct);
      setRules(result.rules);
    } catch (failure) {
      setError(failure.message);
    }
  };
  return (
    <div className="stack" style={{ gap: 16, maxWidth: 560 }} data-testid="pos-discounts">
      <div className="stack" style={{ gap: 8 }}>
        <Field
          label="Most the till can take off a bill (%)"
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={max}
          onChange={(event) => setMax(event.target.value)}
          hint="Nobody can go past this at the till, not even with the manager PIN. 100 means no store-wide limit. Each cashier also has their own limit under Cashiers."
          data-testid="pos-max-discount"
        />
        <div>
          <Button onClick={saveMax} data-testid="save-max-discount">
            Save limit
          </Button>
        </div>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <b>Products with their own limit</b>
        <span className="muted">
          Every other product follows the limit above. Set 0 for a product that must never be
          discounted.
        </span>
        <Field
          label="Find a product"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Type at least 2 letters"
          data-testid="pos-rule-search"
        />
        {found.map((item) => (
          <div key={item.id} className="row" style={{ justifyContent: 'space-between' }}>
            <span>{item.name}</span>
            <Button
              variant="ghost"
              onClick={() => {
                setRule(item.id, 0);
                setTerm('');
              }}
              data-testid="pos-rule-add"
            >
              Limit this product
            </Button>
          </div>
        ))}
        {rules && !rules.length && <span className="muted">No product has its own limit yet.</span>}
        {(rules || []).map((rule) => (
          <RuleRow key={rule.product_id} rule={rule} onSave={setRule} />
        ))}
      </div>
      <ErrorMessage message={error} />
    </div>
  );
}

function RuleRow({ rule, onSave }) {
  const [value, setValue] = useState(String(rule.max_pct));
  return (
    <div className="row" style={{ gap: 8, alignItems: 'flex-end' }} data-testid="pos-rule">
      <div style={{ flex: 1 }}>
        <Field
          label={rule.name}
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          hint={Number(value) === 0 ? 'Never discounted at the till' : `Up to ${value}% off`}
        />
      </div>
      <Button onClick={() => onSave(rule.product_id, Number(value))}>Save</Button>
      <Button variant="ghost" onClick={() => onSave(rule.product_id, null)}>
        Remove
      </Button>
    </div>
  );
}
