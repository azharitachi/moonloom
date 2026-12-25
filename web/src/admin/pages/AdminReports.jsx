import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { adminApi } from '../api/adminApi.js';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { VIEWS } from '../components/reports/ReportViews.jsx';
import { MORE_VIEWS } from '../components/reports/ReportViewsMore.jsx';
import ReportSwitcher from '../components/reports/ReportSwitcher.jsx';
import Button from '../../shared/components/ui/Button.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import Field from '../../shared/components/ui/Field.jsx';
import { PageSkeleton } from '../../shared/components/ui/Feedback.jsx';
import Select from '../../shared/components/ui/Select.jsx';
import Switch from '../../shared/components/ui/Switch.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import {
  REPORTS,
  REPORT_GROUPS,
  RELATED,
  PRESETS,
  presetRange,
  downloadCsv,
} from '../lib/reports.js';
import '../components/reports/reports.css';

const ANY = '__any';
const opt = (value, label) => ({ value, label });
const CHANNELS = [
  opt('all', 'Online and counter'),
  opt('online', 'Online only'),
  opt('counter', 'Counter only'),
];
const STATUS = [opt('', 'All except cancelled and returned'), opt('all', 'Every status')];
const SORTS = {
  products: [opt('revenue', 'Most sales'), opt('units', 'Most sold'), opt('profit', 'Most profit')],
  customers: [
    opt('spent', 'Spent most'),
    opt('orders', 'Most orders'),
    opt('last', 'Latest order'),
  ],
};
const STOCK = [
  opt('all', 'All stock levels'),
  opt('in', 'In stock'),
  opt('low', 'Running low'),
  opt('out', 'Sold out'),
];
const RETURN_STATUS = [
  opt(ANY, 'Any request status'),
  opt('requested', 'Requested'),
  opt('approved', 'Approved'),
  opt('received', 'Received'),
  opt('rejected', 'Rejected'),
];

// Which filters each report understands.
const USES = {
  summary: ['channel', 'branch', 'status', 'payment', 'group', 'compare'],
  products: ['channel', 'branch', 'status', 'category', 'q', 'by', 'sort'],
  categories: ['channel', 'branch', 'status', 'category'],
  payments: ['channel', 'branch', 'status'],
  discounts: ['channel', 'branch', 'status'],
  tax: ['channel', 'branch', 'status', 'payment'],
  returns: ['channel', 'branch', 'returnStatus'],
  customers: ['channel', 'branch', 'status', 'q', 'repeat', 'sort'],
  locations: ['branch', 'status', 'payment'],
  branches: ['channel', 'status', 'payment'],
  cashiers: ['branch', 'status'],
  stock: ['branch', 'category', 'stock', 'threshold', 'q'],
  when: ['channel', 'branch', 'status'],
  newreturning: ['channel', 'branch', 'status', 'group'],
  writeoffs: ['branch'],
  transfers: ['branch'],
  shifts: ['branch'],
  expiry: ['branch'],
};
const UNDATED = ['stock', 'expiry'];
const ALL_VIEWS = { ...VIEWS, ...MORE_VIEWS };

export default function AdminReports() {
  const {
    branches: branchesOn,
    pos: posOn,
    warehouses: warehousesOn,
    stock: stockOn,
    tax: taxOn,
  } = useSettings();
  const [sp, setSp] = useSearchParams();
  const [options, setOptions] = useState(null);
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const [qDraft, setQDraft] = useState(sp.get('q') || '');
  const [drawer, setDrawer] = useState(false);

  const have = {
    branches: branchesOn,
    pos: posOn,
    warehouses: warehousesOn,
    stock: stockOn,
    tax: !!taxOn,
  };
  const available = REPORTS.filter(([, , , needs]) => !needs || have[needs]);
  const asked = sp.get('r');
  const report = available.some((item) => item[0] === asked) ? asked : 'summary';
  const preset = sp.get('range') || '30d';
  const range =
    preset === 'custom'
      ? {
          from: sp.get('from') || presetRange('30d').from,
          to: sp.get('to') || presetRange('30d').to,
        }
      : presetRange(preset);
  const uses = USES[report];
  const dated = !UNDATED.includes(report);

  const get = (key, data = '') => sp.get(key) ?? data;
  const set = (patch) =>
    setSp(
      (old) => {
        const currentParams = new URLSearchParams(old);
        Object.entries(patch).forEach(([key, value]) => {
          if (value === '' || value === null || value === undefined || value === false)
            currentParams.delete(key);
          else currentParams.set(key, value === true ? '1' : value);
        });
        return currentParams;
      },
      { replace: true },
    );
  const pickReport = (id) =>
    setSp(
      (old) => {
        const currentParams = new URLSearchParams();
        currentParams.set('r', id);
        ['range', 'from', 'to', 'channel', 'branch'].forEach(
          (item) => old.get(item) && currentParams.set(item, old.get(item)),
        );
        return currentParams;
      },
      { replace: true },
    );
  // clearing filters keeps the report and its dates
  const reset = () => {
    setQDraft('');
    setSp(
      (old) => {
        const currentParams = new URLSearchParams();
        currentParams.set('r', report);
        ['range', 'from', 'to', 'compare'].forEach(
          (item) => old.get(item) && currentParams.set(item, old.get(item)),
        );
        return currentParams;
      },
      { replace: true },
    );
  };

  useEffect(() => {
    adminApi.reports
      .options()
      .then(setOptions)
      .catch(() => setOptions({ branches: [], categories: [], payment_methods: [], statuses: [] }));
  }, []);
  useEffect(() => {
    const currentSetTimeout = setTimeout(() => {
      if ((sp.get('q') || '') !== qDraft.trim()) set({ q: qDraft.trim() });
    }, 350);
    return () => clearTimeout(currentSetTimeout);
  }, [qDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const params = useMemo(() => {
    const object = { tz: -new Date().getTimezoneOffset() };
    if (dated) {
      object.from = range.from;
      object.to = range.to;
    }
    uses.forEach((us) => {
      const value = sp.get(us);
      if (value) object[us] = value;
    });
    return object;
  }, [sp, report]); // eslint-disable-line react-hooks/exhaustive-deps

  const dateError =
    dated &&
    (range.from > range.to
      ? 'The start date is after the end date.'
      : (new Date(range.to) - new Date(range.from)) / 864e5 > 365
        ? 'Pick a range of one year or less.'
        : '');
  useEffect(() => {
    if (dateError) {
      setState({ loading: false, data: null, error: '' });
      return undefined;
    }
    let live = true;
    setState((previousState) => ({ ...previousState, loading: true, error: '' }));
    adminApi.reports
      .run(report, params)
      .then((data) => live && setState({ loading: false, data, error: '' }))
      .catch(
        (error) =>
          live &&
          setState({
            loading: false,
            data: null,
            error: error.message || 'Could not load this report.',
          }),
      );
    return () => {
      live = false;
    };
  }, [report, params, dateError]);

  const [View, toCsv] = ALL_VIEWS[report];
  const meta = REPORTS.find((currentReport) => currentReport[0] === report);
  const saveCsv = () => {
    const { head, rows } = toCsv(state.data);
    downloadCsv(`${report}-${dated ? `${range.from}_to_${range.to}` : range.from}.csv`, head, rows);
  };

  const place = ['writeoffs', 'transfers', 'expiry'].includes(report);
  const branchOpts = [
    opt(ANY, 'All branches'),
    ...(branchesOn ? [opt('none', 'No branch (online, not assigned)')] : []),
    ...(options?.branches || []).map((branch) => opt(branch.id, branch.name)),
    ...(warehousesOn && place
      ? (options?.warehouses || []).map((warehous) => opt(warehous.id, warehous.name))
      : []),
  ];
  const catOpts = [
    opt(ANY, 'All categories'),
    ...(options?.categories || []).map((category) => opt(category.id, category.name)),
  ];
  const payOpts = [
    opt(ANY, 'Any payment method'),
    ...(options?.payment_methods || []).map((payment_method) =>
      opt(payment_method, payment_method),
    ),
  ];
  const GROUPS = [opt('day', 'By day'), opt('week', 'By week'), opt('month', 'By month')];
  const BY = [opt('product', 'One row per product'), opt('variant', 'One row per size/colour')];
  const has = (key) =>
    uses.includes(key) && (key !== 'branch' || (place ? branchesOn || warehousesOn : branchesOn));
  const sel = (key, list, dflt = '', label = '') => (
    <Select
      label={label}
      value={get(key, dflt) || (list[0]?.value === ANY ? ANY : dflt)}
      options={list}
      onChange={(value) => set({ [key]: value === ANY ? '' : value })}
    />
  );

  // what is narrowing the report right now, as chips you can remove one by one
  const lookup = (list, value) => list.find((item) => item.value === value)?.label || value;
  const sortList = SORTS[report] || [];
  const CHIPS = {
    channel: (value) => (value === 'all' ? null : lookup(CHANNELS, value)),
    branch: (value) => lookup(branchOpts, value),
    category: (value) => lookup(catOpts, value),
    status: (rec) => lookup(STATUS, rec),
    payment: (value) => value,
    returnStatus: (value) => lookup(RETURN_STATUS, value),
    group: (value) => (value === 'day' ? null : lookup(GROUPS, value)),
    by: (actor) => (actor === 'product' ? null : lookup(BY, actor)),
    stock: (value) => (value === 'all' ? null : lookup(STOCK, value)),
    threshold: (value) => (get('stock') === 'low' ? `${value} or fewer` : null),
    sort: (value) => (value === sortList[0]?.value ? null : lookup(sortList, value)),
    repeat: () => 'Came back',
    q: (value) => `“${value}”`,
  };
  const chips = uses
    .filter((us) => us in CHIPS && sp.get(us) && (us !== 'branch' || has('branch')))
    .map((us) => [us, CHIPS[us](sp.get(us))])
    .filter(([, label]) => label);
  const drawerKeys = uses.filter(
    (us) => !['q', 'compare'].includes(us) && (us !== 'branch' || has('branch')),
  );
  const inDrawer = chips.filter(([key]) => key !== 'q').length;
  const unsure = (id) => available.some((item) => item[0] === id);

  const ctl = (label, id, node) => (
    <div className="rp-ctl" data-testid={`rp-f-${id}`}>
      <span className="rp-ctl-label">{label}</span>
      {node}
    </div>
  );

  return (
    <div className="rp">
      <PageHeader
        title="Reports"
        subtitle="See how the shop is doing. Pick a report, set the dates, narrow it with filters."
      >
        <Button
          variant="secondary"
          disabled={!state.data || state.loading}
          onClick={saveCsv}
          data-testid="rp-csv"
        >
          Save as CSV
        </Button>
        <Button variant="secondary" disabled={!state.data} onClick={() => window.print()}>
          Print
        </Button>
      </PageHeader>

      <div className="rp-bar rp-noprint" role="toolbar" aria-label="Report controls">
        <ReportSwitcher
          reports={available}
          groups={REPORT_GROUPS}
          current={report}
          onPick={pickReport}
        />
        {dated && (
          <div className="rp-bar-item" data-testid="rp-range">
            <Select
              label="Dates"
              value={preset}
              options={PRESETS.map(([id, label]) => opt(id, label))}
              onChange={(id) =>
                id === 'custom'
                  ? set({ range: 'custom', from: range.from, to: range.to })
                  : set({ range: id === '30d' ? '' : id, from: '', to: '' })
              }
            />
          </div>
        )}
        {dated && preset === 'custom' && (
          <>
            <Field
              label="From"
              type="date"
              value={range.from}
              max={range.to}
              onChange={(event) => event.target.value && set({ from: event.target.value })}
              data-testid="rp-from"
            />
            <Field
              label="To"
              type="date"
              value={range.to}
              onChange={(event) => event.target.value && set({ to: event.target.value })}
              data-testid="rp-to"
            />
          </>
        )}
        {has('q') && (
          <Field
            label={report === 'customers' ? 'Search customers' : 'Search products'}
            placeholder={report === 'customers' ? 'Name or phone' : 'Name or SKU'}
            value={qDraft}
            maxLength={100}
            onChange={(event) => setQDraft(event.target.value)}
            data-testid="rp-q"
          />
        )}
        {drawerKeys.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => setDrawer(true)}
            data-testid="rp-filters-btn"
            aria-haspopup="dialog"
          >
            <Icon name="filter" /> Filters
            {inDrawer > 0 && (
              <span className="rp-badge" data-testid="rp-filter-count">
                {inDrawer}
              </span>
            )}
          </Button>
        )}
        {has('compare') && (
          <label className="rp-switch" data-testid="rp-compare">
            <Switch
              checked={get('compare') === '1'}
              onChange={(value) => set({ compare: value })}
              label="Compare with the period before"
            />{' '}
            <span>Compare with the period before</span>
          </label>
        )}
      </div>
      {dateError && (
        <Callout tone="danger" title="Check the dates">
          {dateError}
        </Callout>
      )}
      {chips.length > 0 && (
        <div className="rp-chips rp-noprint" data-testid="rp-chips" aria-label="Active filters">
          {chips.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="rp-chip"
              onClick={() => {
                if (key === 'q') setQDraft('');
                set({ [key]: '', ...(key === 'stock' ? { threshold: '' } : {}) });
              }}
              aria-label={`Remove filter ${label}`}
              data-testid={`rp-chip-${key}`}
            >
              {label} <Icon name="close" />
            </button>
          ))}
          <Button variant="ghost" onClick={reset} data-testid="rp-reset">
            Clear filters
          </Button>
        </div>
      )}

      <div className="rp-print-title">
        <h2>{meta[1]}</h2>
        <p>{dated ? `${range.from} to ${range.to}` : `Stock on ${range.from}`}</p>
      </div>
      <header className="rp-title rp-noprint">
        <h2>{meta[1]}</h2>
        <p className="rp-sub">
          {meta[2]}
          {dated && !dateError
            ? ` · ${range.from === range.to ? range.from : `${range.from} to ${range.to}`}`
            : ' · as of now'}
        </p>
        {state.loading && (
          <span className="rp-loading" role="status">
            Updating…
          </span>
        )}
      </header>

      <div data-testid="rp-body" data-report={report} aria-busy={state.loading}>
        {state.error ? (
          <Callout tone="danger" title="Could not load this report">
            {state.error}
          </Callout>
        ) : state.loading && (!state.data || state.data.report !== report) ? (
          <PageSkeleton />
        ) : state.data && state.data.report === report ? (
          <div className="rp-view" style={{ opacity: state.loading ? 0.5 : 1 }}>
            <View data={state.data} />
          </div>
        ) : null}
      </div>

      {(RELATED[report] || []).some(unsure) && (
        <nav className="rp-related rp-noprint" aria-label="Related reports">
          <span>Also worth a look</span>
          {RELATED[report].filter(unsure).map((id) => (
            <button
              key={id}
              type="button"
              className="rp-chip rp-chip-link"
              onClick={() => {
                pickReport(id);
                window.scrollTo({ top: 0 });
              }}
              data-testid={`rp-related-${id}`}
            >
              {REPORTS.find((currentReport) => currentReport[0] === id)[1]}
            </button>
          ))}
        </nav>
      )}

      <Sheet
        open={drawer}
        onClose={() => setDrawer(false)}
        title="Filters"
        variant="drawer"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={reset}
              disabled={!chips.length}
              data-testid="rp-drawer-reset"
            >
              Clear filters
            </Button>
            <Button onClick={() => setDrawer(false)} data-testid="rp-drawer-done">
              Show results
            </Button>
          </>
        }
      >
        <div className="rp-drawer">
          {has('channel') && ctl('Sold', 'channel', sel('channel', CHANNELS, 'all', 'Sold'))}
          {has('branch') &&
            ctl(
              place ? 'Place' : 'Branch',
              'branch',
              sel('branch', branchOpts, '', place ? 'Place' : 'Branch'),
            )}
          {has('category') && ctl('Category', 'category', sel('category', catOpts, '', 'Category'))}
          {has('status') &&
            ctl('Order status', 'status', sel('status', STATUS, '', 'Order status'))}
          {has('payment') &&
            ctl('Payment method', 'payment', sel('payment', payOpts, '', 'Payment method'))}
          {has('returnStatus') &&
            ctl(
              'Return request',
              'returnStatus',
              sel('returnStatus', RETURN_STATUS, '', 'Return request'),
            )}
          {has('group') &&
            ctl('Group the trend', 'group', sel('group', GROUPS, 'day', 'Group the trend'))}
          {has('by') && ctl('Rows', 'by', sel('by', BY, 'product', 'Rows'))}
          {has('stock') && ctl('Stock level', 'stock', sel('stock', STOCK, 'all', 'Stock level'))}
          {has('threshold') && get('stock', 'all') === 'low' && (
            <Field
              label="Low means this many or fewer"
              type="number"
              min={0}
              max={10000}
              value={get('threshold', '5')}
              onChange={(event) => set({ threshold: event.target.value })}
              data-testid="rp-threshold"
            />
          )}
          {has('sort') &&
            ctl('Sort by', 'sort', sel('sort', sortList, sortList[0]?.value, 'Sort by'))}
          {has('repeat') && (
            <label className="rp-switch" data-testid="rp-repeat">
              <Switch
                checked={get('repeat') === '1'}
                onChange={(value) => set({ repeat: value })}
                label="Only people who came back"
              />{' '}
              <span>Only people who came back</span>
            </label>
          )}
        </div>
      </Sheet>
    </div>
  );
}
