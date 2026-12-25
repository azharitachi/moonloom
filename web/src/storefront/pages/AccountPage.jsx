import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { accountApi } from '../api/accountApi.js';
import { inboxApi } from '../../shared/api/inboxApi.js';
import AccountOverview from '../components/account/AccountOverview.jsx';
import AddressesTab from '../components/account/AddressesTab.jsx';
import MessagesTab from '../components/account/MessagesTab.jsx';
import OrdersTab from '../components/account/OrdersTab.jsx';
import SavedTab from '../components/account/SavedTab.jsx';
import PreferencesTab from '../components/account/PreferencesTab.jsx';
import PointsTab from '../components/account/PointsTab.jsx';
import ProfileTab from '../components/account/ProfileTab.jsx';
import PageHeader from '../../shared/components/ui/PageHeader.jsx';
import { HeaderSlot } from '../components/account/HeaderActions.jsx';
import { useAccountArea } from '../../shared/hooks/useAccountArea.js';
import Icon from '../../shared/components/ui/Icon.jsx';
import ModeToggle from '../../shared/components/ui/ModeToggle.jsx';
import Sheet from '../../shared/components/ui/Sheet.jsx';
import { ErrorMessage, Spinner } from '../../shared/components/ui/Feedback.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';
import { useFetch } from '../../shared/hooks/useFetch.js';
import { useSettings, useSite } from '../../shared/hooks/useSettings.js';
import { useUnread } from '../../shared/hooks/useUnread.js';
import useTabParam from '../../shared/hooks/useTabParam.js';
import './account.css';

// The shopper's own console, built like the admin: dark side menu, top bar, page title, bottom tabs on a phone.
// [id, label, icon, title, what the page is for]
const GROUPS = [
  [
    'Shopping',
    [
      ['overview', 'Overview', 'home', null, 'Your orders, messages and details in one place.'],
      [
        'orders',
        'Orders',
        'box',
        'Orders',
        'Track what you ordered, return an item or order it again.',
      ],
      ['messages', 'Messages', 'chat', 'Messages', 'Ask the store about an order or a product.'],
      ['saved', 'Saved', 'heart', 'Saved items', 'Products you have hearted, ready for later.'],
      ['points', 'Points', 'tag', 'Points', 'Points you earn on orders and what they are worth.'],
    ],
  ],
  [
    'My details',
    [
      ['addresses', 'Addresses', 'pin', 'Addresses', 'Where we deliver your orders.'],
      [
        'prefs',
        'Preferences',
        'sliders',
        'Preferences',
        'How the store may contact you and how you like to shop.',
      ],
      ['profile', 'Profile', 'user', 'Profile', 'Your name, phone, email and password.'],
    ],
  ],
];
// the four sections kept in the phone's bottom bar; the rest sit under "More"
const PHONE_MAIN = ['overview', 'orders', 'messages', 'saved'];

export default function AccountPage() {
  useAccountArea();
  const { user, loading: authLoading, logout } = useAuth();
  const site = useSite();
  const { data, error, reload } = useFetch(
    () => (user ? accountApi.get() : Promise.resolve(null)),
    [user?.id],
  );
  const { loyalty, inbox } = useSettings();
  const unread = useUnread(inboxApi.unread, !!user && inbox);
  const groups = GROUPS.map(([title, links]) => [
    title,
    links.filter(([id]) => (id !== 'points' || loyalty) && (id !== 'messages' || inbox)),
  ]);
  const tabs = groups.flatMap(([, links]) => links);
  const [tab, setTab] = useTabParam(tabs.map(([id]) => id));
  const [more, setMore] = useState(false);
  const [slot, setSlot] = useState(null); // where the open section's buttons go (HeaderActions)

  if (authLoading) return <Spinner />;
  if (!user) return <Navigate to="/login?next=/shopper" replace />;
  const main = tabs.filter(([id]) => PHONE_MAIN.includes(id));
  const rest = tabs.filter(([id]) => !PHONE_MAIN.includes(id));
  const current = tabs.find(([id]) => id === tab) || tabs[0];
  const first = user.name.trim().split(' ')[0];
  const initial = user.name.trim()[0]?.toUpperCase();
  const brand = (
    <Link to="/shopper" className="adm-brand">
      <span className="adm-mark">{site.brand.mark}</span>
      <span>
        <b>{site.brand.name}</b>
        <small>My account</small>
      </span>
    </Link>
  );

  return (
    <div className="admin" data-testid="account-shell">
      <aside className="admin-side">
        {brand}
        <nav className="admin-nav" aria-label="Account">
          {groups.map(([title, links]) => (
            <div key={title} className="nav-group">
              <span className="nav-title">{title}</span>
              {links.map(([id, label, icon]) => (
                <a
                  key={id}
                  href={`/shopper?tab=${id}`}
                  data-testid={`acct-tab-${id}`}
                  className={tab === id ? 'active' : ''}
                  aria-current={tab === id ? 'page' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    setTab(id);
                  }}
                >
                  <Icon name={icon} />
                  {label}
                  {id === 'messages' && unread > 0 && <span className="nav-count">{unread}</span>}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-user">
          <span className="avatar-sm">{initial}</span>
          <span className="admin-user-text">
            <b>{user.name}</b>
            <small>{user.email}</small>
          </span>
          <ModeToggle />
          <button type="button" onClick={logout} aria-label="Log out" title="Log out">
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      <div className="admin-body">
        <header className="admin-top">
          <div className="crumbs hide-mobile">
            <Link to="/shopper">My account</Link>
            {current[0] !== 'overview' && (
              <>
                <Icon name="right" />
                <span>{current[1]}</span>
              </>
            )}
          </div>
          <div className="hide-desktop admin-top-title">{brand}</div>
          <div className="admin-top-actions">
            <Link to="/shop" className="btn btn-ghost btn-sm">
              <Icon name="store" /> <span className="hide-mobile">Back to the shop</span>
            </Link>
          </div>
        </header>
        <main className="admin-main" id="admin-main">
          <HeaderSlot.Provider value={slot}>
            <PageHeader title={current[3] || `Hi, ${first}`} subtitle={current[4]}>
              <span ref={setSlot} style={{ display: 'contents' }} />
            </PageHeader>
            <ErrorMessage message={error} />
            {tab === 'overview' && (
              <AccountOverview
                data={data}
                go={setTab}
                unread={unread}
                inbox={inbox}
                loyalty={loyalty}
              />
            )}
            {tab === 'orders' && <OrdersTab onChanged={reload} />}
            {tab === 'messages' && <MessagesTab />}
            {tab === 'points' && <PointsTab />}
            {tab === 'saved' && <SavedTab />}
            {data && tab === 'addresses' && (
              <AddressesTab
                addresses={data.addresses}
                max={data.max_addresses}
                user={data.user}
                onChanged={reload}
              />
            )}
            {data && tab === 'prefs' && <PreferencesTab prefs={data.prefs} onChanged={reload} />}
            {data && tab === 'profile' && <ProfileTab user={data.user} onChanged={reload} />}
          </HeaderSlot.Provider>
        </main>
      </div>

      <nav className="tabbar admin-tabs hide-desktop" aria-label="Account sections">
        {main.map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            data-testid={`acct-tab-${id}`}
            className={`tab tab-btn${tab === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon name={icon} />
            <span>{label}</span>
            {id === 'messages' && unread > 0 && <i className="nav-count">{unread}</i>}
          </button>
        ))}
        <button
          type="button"
          data-testid="acct-more"
          className={`tab tab-btn${rest.some(([id]) => id === tab) ? ' active' : ''}`}
          onClick={() => setMore(true)}
        >
          <Icon name="more" />
          <span>More</span>
        </button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <nav className="more-grid" onClick={() => setMore(false)}>
          {rest.map(([id, label, icon, , about]) => (
            <button
              key={id}
              type="button"
              data-testid={`acct-tab-${id}`}
              className="more-item"
              onClick={() => setTab(id)}
            >
              <span className="more-ic">
                <Icon name={icon} />
              </span>
              <span>
                <b>{label}</b>
                <small>{about}</small>
              </span>
            </button>
          ))}
          <Link to="/shop" className="more-item">
            <span className="more-ic">
              <Icon name="store" />
            </span>
            <span>
              <b>Back to the shop</b>
              <small>Keep shopping</small>
            </span>
          </Link>
        </nav>
        <ModeToggle className="btn btn-ghost btn-block" label />
        <button
          type="button"
          className="btn btn-danger btn-block"
          style={{ marginTop: 14 }}
          onClick={logout}
        >
          <Icon name="logout" /> Log out
        </button>
      </Sheet>
    </div>
  );
}
