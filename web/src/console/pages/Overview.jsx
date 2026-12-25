import React, { useState } from 'react';
import { api } from '../lib/api.js';
import { bigStoreWhy, fmtDay, plural } from '../lib/format.js';
import { go, pending, usePage } from '../lib/usePage.jsx';
import {
  appState,
  baseOf,
  loadCustomers,
  refresh,
  statusOf,
  useStore,
  useStoreStatus,
} from '../state/store.js';
import { renewFlow, startFlow, updateFlow } from '../flows/lifecycle.jsx';
import { storeCommands, updateAllFlow } from '../flows/storeFlows.jsx';
import Icon from '../ui/Icon.jsx';
import Moon, { stateText, ThreadBar } from '../ui/Moon.jsx';
import Select from '../ui/Select.jsx';
import { IconWrap } from '../ui/Field.jsx';
import { menu, toast } from '../ui/ui.js';

// What needs doing for one store: one item each, with its button. `kind` says how urgent it is.
export const attention = (customer, data) => {
  const status = data?.status;
  const out = [];
  if (!status) return out;
  if (!status.ok)
    out.push({
      kind: 'info',
      text: `Cannot read the subscription: ${status.error || 'unknown error'}`,
      label: 'Open',
      run: () => go(`store/${customer.slug}`),
    });
  else if (status.managed && !status.active)
    out.push({
      kind: 'bad',
      text: `ended on ${fmtDay(status.expiresAt)}. Shoppers see the maintenance page.`,
      label: 'Renew 12 months',
      run: () => renewFlow(customer, 12),
    });
  else if (status.managed && status.daysLeft <= 14)
    out.push({
      kind: 'soon',
      text: `ends in ${plural(status.daysLeft, 'day')} (${fmtDay(status.expiresAt)}).`,
      label: 'Renew 12 months',
      run: () => renewFlow(customer, 12),
    });
  if (customer.live && !customer.largeShop && status.ok && bigStoreWhy(customer, status.usage))
    out.push({
      kind: 'soon',
      text: `has ${bigStoreWhy(customer, status.usage)}. Large-shop mode keeps searching fast and the shop light.`,
      label: 'Turn on',
      run: () => go(`store/${customer.slug}/env`),
    });
  if (status.marketingOpen > 0)
    out.push({
      kind: 'soon',
      text: `has ${plural(status.marketingOpen, 'marketing request')} waiting for you.`,
      label: 'Open',
      run: () => go(`store/${customer.slug}/marketing`),
    });
  if (customer.live && customer.needsUpdate)
    out.push({
      kind: 'info',
      text: 'runs an older version of the shop.',
      label: 'Update',
      run: () => updateFlow(customer),
    });
  if (customer.live && !customer.url)
    out.push({
      kind: 'info',
      text: 'has no web address saved yet.',
      label: 'Set address',
      run: () => go(`store/${customer.slug}/address`),
    });
  return out;
};
const SEVERITY = ['bad', 'soon', 'info'];
// how urgent a store is: the worst of its notices (3 = nothing needs doing)
const urgency = (customer) =>
  Math.min(
    3,
    ...attention(customer, appState.st.get(customer.slug)).map((item) =>
      SEVERITY.indexOf(item.kind),
    ),
  );

const FILTERS = [
  ['all', 'All'],
  ['attention', 'Needs attention'],
  ['live', 'Live'],
  ['practice', 'Practice'],
  ['running', 'Running here'],
];
const SORTS = [
  ['soon', 'Ending soonest'],
  ['attention', 'Needs attention first'],
  ['name', 'Name'],
  ['new', 'Newest'],
].map(([value, label]) => ({ value, label }));
const readPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem('console-list') || '{}');
  } catch {
    return {};
  }
};

function StoreRow({ customer }) {
  const [open, setOpen] = useState(false);
  const data = useStoreStatus(customer.slug);
  const status = data?.status;
  const items = attention(customer, data).sort(
    (left, right) => SEVERITY.indexOf(left.kind) - SEVERITY.indexOf(right.kind),
  );
  const worst = items[0]?.kind;
  let version = <span className="faint">–</span>;
  if (customer.live)
    version = customer.needsUpdate ? (
      <span className="pill soon">Update</span>
    ) : (
      `v${customer.version}`
    );
  return (
    <div className={`lr${items.length ? ' attn' : ''}`} data-worst={worst || ''}>
      <div className="who" role="presentation" onClick={() => go(`store/${customer.slug}`)}>
        <span style={{ display: 'flex' }}>
          <Moon status={status} size={34} />
        </span>
        <div style={{ minWidth: 0 }}>
          <b>{customer.name}</b>
          <span className="tiny">{customer.adminEmail}</span>
        </div>
      </div>
      <div>
        {status ? (
          <>
            <div className="row" style={{ gap: 8 }}>
              <b style={{ fontWeight: 650 }}>{stateText(status)}</b>
              {status.ok && status.managed ? (
                <span className="tiny muted">
                  {(status.active ? 'until ' : 'on ') + fmtDay(status.expiresAt)}
                </span>
              ) : (
                <span className="tiny muted">{status.ok ? '' : status.error}</span>
              )}
            </div>
            <ThreadBar status={status} />
          </>
        ) : (
          <span className="skel" />
        )}
      </div>
      <div className="row" style={{ gap: 6 }}>
        {customer.live ? (
          <span className="pill info">Live</span>
        ) : (
          <span className="pill gray">Practice</span>
        )}
        {customer.local ? <span className="pill ok">Running</span> : null}
        <span>
          {items.length ? (
            <button
              type="button"
              className={`attn-btn ${worst}`}
              aria-expanded={open}
              aria-label={`${plural(items.length, 'thing')} to do for ${customer.name}`}
              onClick={() => setOpen(!open)}
            >
              Needs attention · {items.length}
              <Icon name="chev" />
            </button>
          ) : null}
        </span>
      </div>
      <div className="tiny muted">{version}</div>
      <div className="acts">
        <button type="button" className="btn s" onClick={() => go(`store/${customer.slug}`)}>
          Manage
        </button>
        {baseOf(customer) ? (
          <button
            type="button"
            className="btn s"
            title="Shop and admin side by side"
            onClick={() => go(`view/${customer.slug}`)}
          >
            <Icon name="cols" />
            Side by side
          </button>
        ) : null}
        {!baseOf(customer) && !customer.live ? (
          <button type="button" className="btn s" onClick={() => startFlow(customer)}>
            Start
          </button>
        ) : null}
        <button
          type="button"
          className="btn s g"
          title="More"
          aria-label={`More actions for ${customer.name}`}
          onClick={(event) => {
            event.stopPropagation();
            menu(event.currentTarget, storeCommands(customer, false));
          }}
        >
          <Icon name="dots" />
        </button>
      </div>
      <div className="lr-notes" hidden={!items.length || !open}>
        {items.map((item) => (
          <div className={`note ${item.kind}`} key={item.label + item.text}>
            <span className="dot" />
            <span className="t">
              {item.text.replace(/^[a-z]/, (letter) => letter.toUpperCase())}
            </span>
            <button
              type="button"
              className={`btn s${item.kind !== 'info' ? ' p' : ''}`}
              onClick={item.run}
            >
              {item.label}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const ledgerHead = (
  <div className="lr h">
    <span>Store</span>
    <span>Subscription</span>
    <span>Where</span>
    <span>Version</span>
    <span />
  </div>
);

export default function Overview() {
  const state = usePage(loadCustomers);
  const { customers } = useStore();
  const prefs = readPrefs();
  const [filter, setFilter] = useState(prefs.filter || 'all');
  const [sort, setSort] = useState(prefs.sort || 'soon');
  const [query, setQuery] = useState('');
  const wait = pending(state);
  if (wait && !customers.length) return wait;
  const keep = (next) => {
    try {
      localStorage.setItem('console-list', JSON.stringify(next));
    } catch {
      /* not remembered in private mode */
    }
  };
  const text = query.trim().toLowerCase();
  const end = (customer) => {
    const status = statusOf(customer.slug);
    return status?.ok && status.managed ? Date.parse(status.expiresAt) : Infinity;
  };
  const list = customers
    .filter((item) => {
      if (text && !`${item.name} ${item.adminEmail}`.toLowerCase().includes(text)) return false;
      if (filter === 'live') return item.live;
      if (filter === 'practice') return !item.live;
      if (filter === 'running') return !!item.local;
      if (filter === 'attention') return attention(item, appState.st.get(item.slug)).length > 0;
      return true;
    })
    .sort((value, other) => {
      if (sort === 'name') return value.name.localeCompare(other.name);
      if (sort === 'attention')
        return urgency(value) - urgency(other) || value.name.localeCompare(other.name);
      if (sort === 'new') return String(other.onboardedAt).localeCompare(String(value.onboardedAt));
      return end(value) - end(other) || value.name.localeCompare(other.name);
    });

  return (
    <>
      <div className="head">
        <div>
          <h1>Overview</h1>
          <p className="lead">
            {customers.length
              ? 'Every customer store. Anything that needs you is shown on its own row.'
              : 'Set up your first customer store to begin.'}
          </p>
        </div>
        <span className="sp" />
        {customers.some((item) => item.local) ? (
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await api('POST', '/api/stop-all', {});
              toast('Local stores stopped');
              await loadCustomers();
              refresh();
            }}
          >
            Stop local stores
          </button>
        ) : null}
        {customers.filter((item) => item.live).length > 1 ? (
          <button type="button" className="btn" onClick={updateAllFlow}>
            Update all stores
          </button>
        ) : null}
        <a className="btn p" href="#/add">
          <Icon name="plus" />
          Add a store
        </a>
      </div>
      {customers.length ? (
        <>
          <div className="sec">
            <h2>All stores</h2>
            <span className="tiny">{plural(customers.length, 'store')}</span>
          </div>
          <div className="tools">
            <div className="search">
              <IconWrap name="search">
                <input
                  id="q"
                  placeholder="Search stores"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </IconWrap>
            </div>
            <div className="chips">
              {FILTERS.map(([key, label]) => (
                <button
                  type="button"
                  key={key}
                  className={`chip${filter === key ? ' on' : ''}`}
                  onClick={() => {
                    setFilter(key);
                    keep({ filter: key, sort });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="sp" />
            <Select
              value={sort}
              label="Sort stores"
              options={SORTS}
              onChange={(next) => {
                setSort(next);
                keep({ filter, sort: next });
              }}
            />
          </div>
          <div className="ledger">
            {ledgerHead}
            {list.length ? (
              list.map((item) => <StoreRow key={item.slug} customer={item} />)
            ) : (
              <div className="empty">
                <h2>No store matches</h2>
                <p>Try another search or filter.</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="card empty">
          <Moon
            size={56}
            status={{
              ok: true,
              managed: true,
              active: true,
              startedAt: new Date(Date.now() - 1e3).toISOString(),
              expiresAt: new Date(Date.now() + 9e9).toISOString(),
            }}
          />
          <h2 style={{ marginTop: 14 }}>No stores yet</h2>
          <p>
            A store gets its own database, its own admin account and a subscription. It takes about
            a minute.
          </p>
          <a className="btn p" href="#/add">
            Add your first store
          </a>
        </div>
      )}
    </>
  );
}
