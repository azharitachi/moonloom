import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { inboxApi } from '../../../shared/api/inboxApi.js';
import { useUnread } from '../../../shared/hooks/useUnread.js';
import { useSettings } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Desktop header: log in icon, or an avatar with a menu (account, admin, log out) when signed in.
export default function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const { inbox } = useSettings();
  const unread = useUnread(inboxApi.unread, !!user && inbox);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const esc = (event) => event.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!user)
    return (
      <Link to="/login" className="icon-btn hide-mobile" aria-label="Log in">
        <Icon name="user" />
      </Link>
    );
  const go = (to) => {
    setOpen(false);
    navigate(to);
  };
  return (
    <div className="acct hide-mobile" ref={ref}>
      <button
        type="button"
        className="acct-btn"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((previousOpen) => !previousOpen)}
      >
        {user.name.trim()[0]?.toUpperCase()}
      </button>
      {open && (
        <div className="nav-pop acct-pop" role="menu">
          <div className="acct-who">
            <strong>{user.name}</strong>
            <span className="muted">{user.email}</span>
          </div>
          <button type="button" role="menuitem" onClick={() => go('/shopper')}>
            <Icon name="box" /> My orders & account
          </button>
          {inbox && (
            <button type="button" role="menuitem" onClick={() => go('/shopper?tab=messages')}>
              <Icon name="chat" /> Messages
              {unread > 0 && <span className="nav-count">{unread}</span>}
            </button>
          )}
          {user.role === 'branch' && (
            <button type="button" role="menuitem" onClick={() => go('/branch')}>
              <Icon name="store" /> Branch orders
            </button>
          )}
          {user.role === 'admin' && (
            <button type="button" role="menuitem" onClick={() => go('/admin')}>
              <Icon name="store" /> Admin panel
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            className="acct-out"
            onClick={() => {
              setOpen(false);
              logout();
              navigate('/');
            }}
          >
            <Icon name="logout" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
