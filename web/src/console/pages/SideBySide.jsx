import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { startFlow } from '../flows/lifecycle.jsx';
import { stopFlow } from '../flows/settingsFlows.jsx';
import { baseOf, bySlug, loadCustomers, useStore } from '../state/store.js';
import Moon from '../ui/Moon.jsx';
import Select from '../ui/Select.jsx';

const read = () => {
  try {
    return JSON.parse(localStorage.getItem('console-view') || '{}');
  } catch {
    return {};
  }
};

// Whether the screen is phone-sized right now (and when it turns sideways).
function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const change = () => setNarrow(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return narrow;
}

function Pane({ title, hint, shown, children }) {
  return (
    <div
      className="card"
      style={{
        padding: 0,
        margin: 0,
        display: shown ? 'flex' : 'none',
        flexDirection: 'column',
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      <div
        className="row"
        style={{
          padding: '9px 14px',
          borderBottom: '1px solid var(--line)',
          background: '#FAF9FD',
        }}
      >
        <b>{title}</b>
        <span className="small muted">{hint}</span>
      </div>
      <div
        style={{
          flex: '1 1 0',
          minHeight: 0,
          background: '#E3E2EC',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

// The shop and its admin next to each other, each keeping its own sign-in.
export default function SideBySide() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { customers } = useStore();
  const narrow = useNarrow();
  const [prefs, setPrefs] = useState(() => ({
    mode: read().mode || 'both',
    phone: !!read().phone,
  }));
  const shopper = useRef(null);
  const admin = useRef(null);
  useEffect(() => {
    if (!customers.length) loadCustomers();
  }, [customers.length]);
  const keep = (next) => {
    setPrefs(next);
    localStorage.setItem('console-view', JSON.stringify(next));
  };

  if (!customers.length)
    return (
      <div className="card empty">
        <h2>No stores yet</h2>
        <Link className="btn p" to="/add">
          Add a store
        </Link>
      </div>
    );
  const customer = bySlug(slug) || customers.find((item) => baseOf(item)) || customers[0];
  if (customer.slug !== slug) return <Navigate to={`/view/${customer.slug}`} replace />;
  const base = baseOf(customer);
  const picker = (
    <Select
      value={customer.slug}
      label="Store"
      options={customers.map((item) => ({
        value: item.slug,
        label: `${item.name} · ${item.live ? 'live' : item.local ? 'running here' : 'not running'}`,
      }))}
      onChange={(next) => navigate(`/view/${next}`)}
    />
  );
  const head = (
    <>
      <h1 style={{ fontSize: '1.5rem', marginRight: 6 }}>Side by side</h1>
      {picker}
      <span className="sp" />
    </>
  );
  if (!base)
    return (
      <>
        <div className="side-bar">{head}</div>
        <div className="card empty">
          <Moon status={null} size={44} />
          <h2 style={{ marginTop: 12 }}>
            {customer.live
              ? 'This store has no web address yet'
              : `${customer.name} is not running`}
          </h2>
          <p>
            {customer.live
              ? 'Publish it, or type its address on the Address tab, then come back.'
              : 'Start it on this computer to see the shop and its admin together.'}
          </p>
          {customer.live ? (
            <Link className="btn p" to={`/store/${customer.slug}/address`}>
              Set the address
            </Link>
          ) : (
            <button type="button" className="btn p" onClick={() => startFlow(customer)}>
              Start on this computer
            </button>
          )}
        </div>
      </>
    );

  // A phone has room for one pane at a time: "Both" and "Phone width" are hidden there and the shopper shows first. The saved
  // choice is left alone, so the desktop keeps its own.
  const mode = narrow && prefs.mode === 'both' ? 'shopper' : prefs.mode;
  const phone = prefs.phone && !narrow;
  const popOut = (kind) =>
    window.open(
      kind === 'admin' ? `${base}/admin` : `${base}/`,
      `ml-pane-${kind}-${customer.slug}-w`,
      `popup,width=${kind === 'admin' ? 1280 : 460},height=860`,
    );
  const frame = (kind, ref, style) => (
    <iframe
      ref={ref}
      name={`ml-pane-${kind}-${customer.slug}`}
      src={kind === 'admin' ? `${base}/admin` : `${base}/`}
      title={kind === 'admin' ? 'Admin' : 'Shopper'}
      style={{ alignSelf: 'stretch', height: 'auto', border: 0, background: '#fff', ...style }}
      allow="clipboard-write"
    />
  );
  return (
    <>
      <div className="side-bar">
        {head}
        <div className="chips">
          {[
            ['both', 'Both'],
            ['shopper', 'Shopper'],
            ['admin', 'Admin'],
          ].map(([key, text]) => (
            <button
              type="button"
              key={key}
              className={`chip${key === 'both' ? ' desk-only' : ''}${key === mode ? ' on' : ''}`}
              onClick={() => keep({ ...prefs, mode: key === 'both' && narrow ? 'shopper' : key })}
            >
              {text}
            </button>
          ))}
          <button
            type="button"
            className={`chip desk-only${phone ? ' on' : ''}`}
            title="Show the shopper side at phone width"
            onClick={() => keep({ ...prefs, phone: !prefs.phone })}
          >
            Phone width
          </button>
        </div>
        <button
          type="button"
          className="btn s"
          onClick={() => {
            // loading the same address again reloads both panes
            for (const ref of [shopper, admin]) if (ref.current) ref.current.src = ref.current.src; // eslint-disable-line no-self-assign
          }}
        >
          Reload
        </button>
        <button
          type="button"
          className="btn s desk-only"
          title="If a pane stays blank, open each in its own window. They still keep separate sign-ins."
          onClick={() => {
            popOut('shopper');
            popOut('admin');
          }}
        >
          Own windows
        </button>
        {!customer.live ? (
          <button type="button" className="btn s d" onClick={() => stopFlow(customer)}>
            Stop
          </button>
        ) : null}
      </div>
      <p className="small muted desk-only" style={{ margin: '-2px 0 12px' }}>
        {customer.live ? `Live store at ${base}. ` : `Running on this computer at ${base}. `}
        Each side keeps its own sign-in: be a shopper on the left and the admin on the right at the
        same time.
      </p>
      <div
        className="side-stage"
        style={{
          gridTemplateColumns: mode === 'both' ? (phone ? '420px 1fr' : '1fr 1fr') : '1fr',
        }}
      >
        <Pane title="Shopper" hint="what customers see" shown={mode !== 'admin'}>
          {frame('shopper', shopper, { flex: phone ? '0 1 390px' : '1 1 auto' })}
        </Pane>
        <Pane title="Admin" hint={`sign in as ${customer.adminEmail}`} shown={mode !== 'shopper'}>
          {frame('admin', admin, { flex: '1 1 auto' })}
        </Pane>
      </div>
    </>
  );
}
