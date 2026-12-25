import { NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import { useSite } from '../../../shared/hooks/useSettings.js';
import Icon from '../../../shared/components/ui/Icon.jsx';

// Pages that bring their own bottom action bar hide the tab bar.
const HIDE_ON = /^\/(product|checkout|order)/;

export default function TabBar() {
  const { pathname } = useLocation();
  const { count } = useCart();
  const { user } = useAuth();
  const { openCart } = useCartDrawer();
  const { nav } = useSite();
  if (HIDE_ON.test(pathname) || nav.bottom_bar === 'off') return null;

  const items = [
    { to: '/', label: 'Home', icon: 'home', end: true },
    { to: '/shop', label: 'Shop', icon: 'grid' },
    { act: openCart, label: 'Cart', icon: 'bag', badge: count },
    { to: user ? '/shopper' : '/login', label: user ? 'Account' : 'Log in', icon: 'user' },
  ];
  return (
    <nav
      className={`tabbar hide-desktop${nav.bottom_bar === 'floating' ? ' tabbar--floating' : ''}`}
      aria-label="Tabs"
    >
      {items.map((item) =>
        item.act ? (
          <button key={item.label} type="button" className="tab" onClick={item.act}>
            <span className="tab-icon">
              <Icon name={item.icon} />
              {item.badge > 0 && <span className="badge-dot">{item.badge}</span>}
            </span>
            {item.label}
          </button>
        ) : (
          <NavLink key={item.label} to={item.to} end={item.end} className="tab">
            <span className="tab-icon">
              <Icon name={item.icon} />
              {item.badge > 0 && <span className="badge-dot">{item.badge}</span>}
            </span>
            {item.label}
          </NavLink>
        ),
      )}
    </nav>
  );
}
