import React, { useEffect } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { goLiveFlow, startFlow } from '../flows/lifecycle.jsx';
import { stopFlow } from '../flows/settingsFlows.jsx';
import { logFlow } from '../flows/storeFlows.jsx';
import { loadCustomers, baseOf, bySlug, useStore, useStoreStatus } from '../state/store.js';
import { api } from '../lib/api.js';
import { toast } from '../ui/ui.js';
import Icon from '../ui/Icon.jsx';
import MobileTabs from '../ui/MobileTabs.jsx';
import Moon, { StatePill } from '../ui/Moon.jsx';
import AccessTab from './store/AccessTab.jsx';
import AddressTab from './store/AddressTab.jsx';
import DataTab from './store/DataTab.jsx';
import EnvTab from './store/EnvTab.jsx';
import MarketingTab from './store/MarketingTab.jsx';
import SubscriptionTab from './store/SubscriptionTab.jsx';
import UpdatesTab from './store/UpdatesTab.jsx';

const TABS = [
  ['subscription', 'Subscription'],
  ['updates', 'Updates'],
  ['access', 'Access and support'],
  ['env', 'Environment'],
  ['address', 'Address'],
  ['marketing', 'Marketing'],
  ['data', 'Test data'],
];

// Opens the store's admin already signed in as its admin (a one-time code, valid two minutes, in the address "#" part).
async function openAdmin(base) {
  const tab = window.open('', '_blank'); // opened now, filled in below, so the browser does not block it
  try {
    // say what is happening while the store is asked for the code (this can take several seconds)
    tab?.document?.write(
      '<title>Opening the admin…</title><body style="font:16px system-ui;margin:3rem;color:#334">Signing you in to the store admin… this can take a few seconds.</body>',
    );
  } catch {
    /* the tab is not ours to write to: leave it blank */
  }
  try {
    const { code, by } = await api('POST', `/api/customers/${base.slug}/open-admin`);
    const url = `${base.url}/admin/impersonate#code=${code}&by=${encodeURIComponent(by)}`;
    if (tab) tab.location.href = url;
    else window.location.href = url;
  } catch (error) {
    if (tab) tab.close();
    toast(error.message || 'Could not open the admin.');
  }
}

export default function OneStore() {
  const { slug, tab: asked } = useParams();
  const navigate = useNavigate();
  const { customers } = useStore();
  const customer = bySlug(slug);
  const data = useStoreStatus(slug);
  useEffect(() => {
    if (!customers.length) loadCustomers();
  }, [customers.length]);
  if (!customers.length) return <span className="skel" />;
  if (!customer) return <Navigate to="/" replace />;
  const tab = TABS.some(([key]) => key === asked) ? asked : 'subscription';
  const status = data?.status;
  const base = baseOf(customer);
  let body = <span className="skel" />;
  if (tab === 'data') body = <DataTab customer={customer} />;
  else if (tab === 'env') body = <EnvTab customer={customer} />;
  else if (tab === 'marketing') body = <MarketingTab customer={customer} />;
  else if (tab === 'address') body = <AddressTab customer={customer} />;
  else if (status && tab === 'subscription')
    body = <SubscriptionTab med={customer} status={status} />;
  else if (status && tab === 'updates') body = <UpdatesTab customer={customer} text={status} />;
  else if (data && tab === 'access') body = <AccessTab customer={customer} data={data} />;
  return (
    <>
      <Link
        to="/"
        className="small muted"
        style={{ textDecoration: 'none', display: 'inline-block', marginBottom: 12 }}
      >
        ← Overview
      </Link>
      <div className="hero">
        <span style={{ display: 'flex' }}>
          <Moon status={status} size={64} />
        </span>
        <div>
          <h1>{customer.name}</h1>
          <div className="row" style={{ marginTop: 8, gap: 8 }}>
            {status ? <StatePill status={status} /> : <span className="skel" />}
            <span className={`pill ${customer.live ? 'info' : 'gray'}`}>
              {customer.live ? 'Live' : 'Practice'}
            </span>
            {customer.local ? <span className="pill ok">Running here</span> : null}
            <span className="small muted">{customer.adminEmail}</span>
          </div>
        </div>
        <span className="sp" />
        <div className="row">
          {base ? (
            <a className="btn" href={base} target="_blank" rel="noreferrer">
              <Icon name="ext" />
              Shop
            </a>
          ) : null}
          {base ? (
            <button
              type="button"
              className="btn"
              title="Opens the store's admin, signed in as its admin"
              onClick={() => openAdmin({ slug: customer.slug, url: base })}
            >
              <Icon name="ext" />
              Open admin
            </button>
          ) : null}
          {base ? (
            <Link className="btn p" to={`/view/${customer.slug}`}>
              <Icon name="cols" />
              Side by side
            </Link>
          ) : null}
          {!base && !customer.live ? (
            <button type="button" className="btn p" onClick={() => startFlow(customer)}>
              Start on this computer
            </button>
          ) : null}
          {!customer.live ? (
            <button type="button" className="btn" onClick={() => logFlow(customer)}>
              Log
            </button>
          ) : null}
          {customer.local ? (
            <button type="button" className="btn" onClick={() => stopFlow(customer)}>
              Stop
            </button>
          ) : null}
          {!customer.live ? (
            <button type="button" className="btn" onClick={() => goLiveFlow(customer)}>
              Make it live
            </button>
          ) : null}
        </div>
      </div>
      <MobileTabs
        label="Section"
        items={TABS.map(([key, label]) => ({ key, label }))}
        active={tab}
        onPick={(key) => navigate(`/store/${slug}/${key}`)}
      />
      <div className="tabs has-m">
        {TABS.map(([key, label]) => (
          <Link key={key} className={key === tab ? 'on' : ''} to={`/store/${slug}/${key}`}>
            {label}
          </Link>
        ))}
      </div>
      <div key={tab}>{body}</div>
    </>
  );
}
