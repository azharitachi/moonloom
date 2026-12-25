import React, { Component, Suspense, useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { api } from './lib/api.js';
import { PageSkeleton } from './lib/usePage.jsx';
import { loadCustomers, meta, emit } from './state/store.js';
import { track } from './lib/jobs.js';
import Consent from './pages/Consent.jsx';
import Overview from './pages/Overview.jsx';
import Shell from './ui/Shell.jsx';
import { SignedOut, useIdle } from './ui/Idle.jsx';

import AddStore from './pages/AddStore.jsx';
import Billing from './pages/Billing.jsx';
import Commissions from './pages/Commissions.jsx';
import Setup from './pages/Setup.jsx';
import Approvals from './pages/Approvals.jsx';
import Activity from './pages/Activity.jsx';
import Contracts from './pages/Contracts.jsx';
import People from './pages/People.jsx';
import Agreements from './pages/Agreements.jsx';
import Access from './pages/Access.jsx';
import Caches from './pages/Caches.jsx';
import Signups from './pages/Signups.jsx';
import OneStore from './pages/OneStore.jsx';
import SideBySide from './pages/SideBySide.jsx';

// A page that throws while it draws shows its message in place of the page, like a failed load.
class Guard extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(before) {
    const { at } = this.props;
    const { error } = this.state;
    if (before.at !== at && error) this.setState({ error: null });
  }

  render() {
    const { error } = this.state;
    const { children } = this.props;
    return error ? <div className="notice bad">{error.message}</div> : children;
  }
}

function Pages() {
  const where = useLocation().pathname;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [where]);
  return (
    <Guard at={where}>
      <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="add" element={<AddStore />} />
          <Route path="billing" element={<Billing />} />
          <Route path="commissions" element={<Commissions />} />
          <Route path="setup" element={<Setup />} />
          <Route path="approvals" element={<Approvals />} />
          <Route path="activity" element={<Activity />} />
          <Route path="contracts/*" element={<Contracts />} />
          <Route path="partners" element={<People />} />
          <Route path="agreements" element={<Agreements />} />
          <Route path="access" element={<Access />} />
          <Route path="caches" element={<Caches />} />
          <Route path="signups" element={<Signups />} />
          <Route path="store/:slug/:tab?" element={<OneStore />} />
          <Route path="view/:slug?" element={<SideBySide />} />
          <Route path="*" element={<Overview />} />
        </Routes>
      </Suspense>
    </Guard>
  );
}

export default function App() {
  const [boot, setBoot] = useState({ stage: 'loading', error: null });
  const location = useLocation();
  const cloud = boot.stage === 'ready' ? !!meta.cloud : null;
  const signedOut = useIdle(cloud);

  useEffect(() => {
    (async () => {
      try {
        meta.me = await api('GET', '/api/me');
        if (meta.me.needsConsent) {
          setBoot({ stage: 'consent' }); // a sales partner signs the agreement before seeing anything
          return;
        }
        Object.assign(meta, await api('GET', '/api/meta'));
        emit();
        if (meta.running) track(meta.running.id).catch(() => {});
        await loadCustomers();
        setBoot({ stage: 'ready' });
      } catch (error) {
        setBoot({ stage: 'error', error });
      }
    })();
  }, []);

  if (signedOut) return <SignedOut cloud={cloud} />;
  if (boot.stage === 'consent') return <Consent me={meta.me} />;
  const wide = location.pathname.startsWith('/view');
  let body = <PageSkeleton />;
  if (boot.stage === 'error') body = <div className="notice bad">{boot.error.message}</div>;
  else if (boot.stage === 'ready') body = <Pages />;
  return <Shell wide={wide}>{body}</Shell>;
}
