import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useAdminArea } from '../hooks/useAdminArea.js';
import { useSite, useFeatures } from '../../shared/hooks/useSettings.js';
import ModeToggle from '../../shared/components/ui/ModeToggle.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import AdminTabBar from './AdminTabBar.jsx';
import { staffInboxApi } from '../../shared/api/inboxApi.js';
import { useUnread } from '../../shared/hooks/useUnread.js';
import { firstOpen, mayOpen, sectionOf, titleOf, visibleSections } from './adminLinks.js';
import { AccessProvider, useAccess } from '../hooks/useAccess.jsx';
import Callout from '../../shared/components/ui/Callout.jsx';
import { Spinner } from '../../shared/components/ui/Feedback.jsx';
import { ConfirmProvider } from '../../shared/components/ui/Confirm.jsx';
import CommandPalette from './keys/CommandPalette.jsx';
import ShortcutGuide, { Keys } from './keys/ShortcutGuide.jsx';
import { useAdminKeys } from './keys/useAdminKeys.js';
import SignInAsPanel from './SignInAsPanel.jsx';
import {
  SubscriptionBanner,
  SubscriptionCard,
  SubscriptionPill,
  useSubscription,
} from './Subscription.jsx';
import { MOD, navKey, ALT } from '../lib/shortcuts.js';

function Brand() {
  const site = useSite();
  return (
    <Link to="/admin" className="adm-brand">
      <span className="adm-mark">{site.brand.mark}</span>
      <span>
        <b>{site.brand.name}</b>
        <small>Admin</small>
      </span>
    </Link>
  );
}

const HelpDrawer = lazy(() => import('./help/HelpDrawer.jsx'));

// The owner sees everything; a staff member sees only the pages their permissions open.
export default function AdminShell() {
  return (
    <AccessProvider>
      <Shell />
    </AccessProvider>
  );
}

function Shell() {
  useAdminArea();
  const access = useAccess();
  const { user, logout, impersonating } = useAuth();
  const [signInAs, setSignInAs] = useState(false);
  const { pathname } = useLocation();
  const features = useFeatures();
  const unread = useUnread(staffInboxApi.unread, features.inbox && access.can('messages.view'));
  const here = titleOf(pathname);
  const sections = visibleSections(features, access);
  const current = sectionOf(pathname, sections);
  const initial = (user.name || user.email || 'A').trim()[0].toUpperCase();
  const deeper = pathname !== here.path && pathname !== `${here.path}/`;
  const navigate = useNavigate();
  const sub = useSubscription();
  const [palette, setPalette] = useState(false);
  const [guide, setGuide] = useState(false);
  const [help, setHelp] = useState(false);
  const openPalette = useCallback(() => {
    setGuide(false);
    setHelp(false);
    setPalette(true);
  }, []);
  const openGuide = useCallback(() => {
    setPalette(false);
    setGuide(true);
  }, []);
  const openHelp = useCallback(() => {
    setPalette(false);
    setHelp((previousHelp) => !previousHelp);
  }, []);
  useAdminKeys({ navigate, openPalette, openGuide, openHelp });

  // after every page change, put the keyboard at the top of the new page (not back on the menu link you just used)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const h1 = document.querySelector('.admin-main h1');
    if (h1) {
      h1.tabIndex = -1;
      h1.focus({ preventScroll: true });
    }
    document.title = `${h1?.textContent || here.label} · Admin`;
  }, [pathname, here.label]);

  return (
    <ConfirmProvider>
      <div className="admin">
        <a
          className="skip-link"
          href="#admin-main"
          onClick={(event) => {
            event.preventDefault();
            document.getElementById('admin-main')?.focus();
          }}
        >
          Skip to content
        </a>
        <aside className="admin-side">
          <Brand />
          <nav className="admin-nav" aria-label="Admin">
            {sections.map((section) => (
              <NavLink
                key={section.key}
                to={section.links[0].to}
                end={section.key === 'home'}
                className={current?.key === section.key ? 'active' : ''}
                aria-keyshortcuts={
                  navKey(section.links[0].to) && `Alt+${navKey(section.links[0].to).toUpperCase()}`
                }
              >
                <Icon name={section.icon} />
                {section.title}
                {section.key === 'customers' && unread > 0 && (
                  <span className="nav-count">{unread}</span>
                )}
              </NavLink>
            ))}
          </nav>
          <SubscriptionCard sub={sub} />
          <div className="admin-user">
            <span className="avatar-sm">{initial}</span>
            <span className="admin-user-text">
              <b>{user.name || 'Admin'}</b>
              <small>{user.email}</small>
            </span>
            <ModeToggle />
            {user.role === 'admin' && !impersonating && (
              <button
                onClick={() => setSignInAs(true)}
                aria-label="Sign in as someone"
                title="Sign in as one of your people"
                data-testid="signin-as-open"
              >
                <Icon name="users" />
              </button>
            )}
            <button onClick={logout} aria-label="Log out" title="Log out">
              <Icon name="logout" />
            </button>
          </div>
        </aside>
        <SignInAsPanel open={signInAs} onClose={() => setSignInAs(false)} />

        <div className="admin-body">
          <header className="admin-top">
            <div className="crumbs hide-mobile">
              <Link to="/admin">Admin</Link>
              {here.path !== '/admin' && (
                <>
                  <Icon name="right" />
                  <Link to={here.path}>{here.label}</Link>
                </>
              )}
              {deeper && !pathname.startsWith('/admin/help') && (
                <>
                  <Icon name="right" />
                  <span>
                    {pathname.endsWith('/new')
                      ? 'New'
                      : pathname.endsWith('/prices')
                        ? 'Update prices'
                        : 'Edit'}
                  </span>
                </>
              )}
            </div>
            <div className="hide-desktop admin-top-title">
              <Brand />
            </div>
            <div className="admin-top-actions">
              <SubscriptionPill sub={sub} />
              <button
                type="button"
                className="top-jump"
                onClick={openPalette}
                aria-keyshortcuts="Control+K Meta+K"
              >
                <Icon name="search" />
                <span className="hide-mobile">Jump to…</span>
                <Keys keys={[MOD, 'K']} />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={openHelp}
                aria-label="Help for this page"
                title={`Help for this page (${ALT}+H)`}
                aria-keyshortcuts="Alt+H"
              >
                <Icon name="help" /> <span className="hide-mobile">Help</span>
              </button>
              <Link to="/" target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                <Icon name="store" /> <span className="hide-mobile">View store</span>
              </Link>
            </div>
          </header>
          <main className="admin-main" id="admin-main" tabIndex={-1}>
            <SubscriptionBanner sub={sub} />
            {!access.ready && <Spinner />}
            {access.ready && mayOpen(here.path, access) && current?.links.length > 1 && (
              <nav className="sec-tabs" aria-label={current.title}>
                {current.links.map((link) => (
                  <NavLink key={link.to} to={link.to} end={link.to === '/admin'}>
                    {link.label}
                    {link.to === '/admin/inbox' && unread > 0 && (
                      <span className="nav-count">{unread}</span>
                    )}
                  </NavLink>
                ))}
              </nav>
            )}
            {access.ready && mayOpen(here.path, access) && <Outlet />}
            {access.ready && !mayOpen(here.path, access) && here.path === '/admin' && (
              <Navigate to={firstOpen(features, access)} replace />
            )}
            {access.ready && !mayOpen(here.path, access) && here.path !== '/admin' && (
              <Callout tone="warn" title="You do not have access to this page">
                Ask the store owner to give you permission for {here.label}.
              </Callout>
            )}
          </main>
        </div>
        <AdminTabBar onLogout={logout} />
        <CommandPalette
          open={palette}
          onClose={() => setPalette(false)}
          navigate={navigate}
          onGuide={openGuide}
          onLogout={logout}
        />
        <ShortcutGuide open={guide} onClose={() => setGuide(false)} />
        {help && (
          <Suspense fallback={null}>
            <HelpDrawer open onClose={() => setHelp(false)} path={pathname} />
          </Suspense>
        )}
      </div>
    </ConfirmProvider>
  );
}
