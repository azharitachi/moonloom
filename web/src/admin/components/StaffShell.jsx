import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useAdminArea } from '../hooks/useAdminArea.js';
import { useSite } from '../../shared/hooks/useSettings.js';
import ModeToggle from '../../shared/components/ui/ModeToggle.jsx';
import Icon from '../../shared/components/ui/Icon.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { ConfirmProvider } from '../../shared/components/ui/Confirm.jsx';

// The frame for everyone who is not the owner but works in the admin area: branch managers, warehouse staff.
// It is the owner's frame (same sidebar, top bar, page title and phone tab bar) with only that person's own sections in it,
// so every user of the application sees the same design language.
//   place    the branch or warehouse they work for        kind  'Branch' | 'Warehouse'
//   tabs     [{ value, label, icon, badge? }]             tab / onTab  the current section and how to change it
//   title / subtitle   the page heading                   actions  buttons on the right of the heading
export default function StaffShell({
  place,
  kind,
  tabs,
  tab,
  onTab,
  title,
  subtitle,
  actions,
  children,
}) {
  useAdminArea();
  const { user, logout } = useAuth();
  const site = useSite();
  const [more, setMore] = useState(false);
  const here = tabs.find((currentTab) => currentTab.value === tab) || tabs[0];
  const initial = (user.name || user.email || 'S').trim()[0].toUpperCase();
  const main = tabs.slice(0, 4);
  const rest = tabs.slice(4);
  const go = (page) => (event) => {
    event.preventDefault();
    onTab(page);
  };
  function Brand() {
    return (
      <Link to="/" className="adm-brand">
        <span className="adm-mark">{site.brand.mark}</span>
        <span>
          <b>{place || `Your ${kind.toLowerCase()}`}</b>
          <small>{kind}</small>
        </span>
      </Link>
    );
  }
  return (
    <ConfirmProvider>
      <div className="admin" data-testid="staff-shell">
        <aside className="admin-side">
          <Brand />
          <nav className="admin-nav" aria-label={kind}>
            <div className="nav-group">
              <span className="nav-title">
                {kind === 'Warehouse' ? 'Your warehouse' : 'Your branch'}
              </span>
              {tabs.map((currentTab) => (
                <a
                  key={currentTab.value}
                  href={`?tab=${currentTab.value}`}
                  className={currentTab.value === here.value ? 'active' : ''}
                  aria-current={currentTab.value === here.value ? 'page' : undefined}
                  onClick={go(currentTab.value)}
                >
                  <Icon name={currentTab.icon} />
                  {currentTab.label}
                  {currentTab.badge ? <span className="nav-key">{currentTab.badge}</span> : null}
                </a>
              ))}
            </div>
          </nav>
          <div className="admin-user">
            <span className="avatar-sm">{initial}</span>
            <span className="admin-user-text">
              <b>{user.name || kind}</b>
              <small>{user.email}</small>
            </span>
            <ModeToggle />
            <button onClick={logout} aria-label="Log out" title="Log out">
              <Icon name="logout" />
            </button>
          </div>
        </aside>
        <div className="admin-body">
          <header className="admin-top">
            <div className="crumbs hide-mobile">
              <span>{place || kind}</span>
              <Icon name="right" />
              <span>{here.label}</span>
            </div>
            <div className="hide-desktop admin-top-title">
              <Brand />
            </div>
            <div className="admin-top-actions">
              <Link to="/" target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                <Icon name="store" /> <span className="hide-mobile">View store</span>
              </Link>
            </div>
          </header>
          <main className="admin-main" id="admin-main" tabIndex={-1}>
            <PageHeader title={title || here.label} subtitle={subtitle}>
              {actions}
            </PageHeader>
            {children}
          </main>
        </div>
        <nav className="tabbar admin-tabs hide-desktop" aria-label={kind}>
          {(rest.length ? main.slice(0, 3) : main).map((item) => (
            <a
              key={item.value}
              href={`?tab=${item.value}`}
              className={`tab${item.value === here.value ? ' active' : ''}`}
              onClick={go(item.value)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </a>
          ))}
          <button className="tab tab-btn" onClick={() => setMore(true)}>
            <Icon name="more" />
            <span>More</span>
          </button>
        </nav>
        <Sheet open={more} onClose={() => setMore(false)} title="More">
          <nav className="more-grid" onClick={() => setMore(false)}>
            {(rest.length ? tabs.slice(3) : []).map((item) => (
              <a
                key={item.value}
                href={`?tab=${item.value}`}
                className="more-item"
                onClick={go(item.value)}
              >
                <span className="more-ic">
                  <Icon name={item.icon} />
                </span>
                <span>
                  <b>{item.label}</b>
                </span>
              </a>
            ))}
            <Link to="/" className="more-item">
              <span className="more-ic">
                <Icon name="store" />
              </span>
              <span>
                <b>View store</b>
                <small>Open the shop as a customer</small>
              </span>
            </Link>
            <button type="button" className="more-item" onClick={logout}>
              <span className="more-ic">
                <Icon name="logout" />
              </span>
              <span>
                <b>Log out</b>
              </span>
            </button>
          </nav>
        </Sheet>
      </div>
    </ConfirmProvider>
  );
}
