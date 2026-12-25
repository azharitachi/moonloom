import { Link } from 'react-router-dom';
import { useCart } from '../../context/CartContext.jsx';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import HeaderSearch from '../search/HeaderSearch.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import ModeToggle from '../../../shared/components/ui/ModeToggle.jsx';
import AccountMenu from './AccountMenu.jsx';
import Brand from './Brand.jsx';
import MainNav from './MainNav.jsx';

export default function Header({ onMenu }) {
  const { count } = useCart();
  const { open: cartOpen, openCart, closeCart } = useCartDrawer();
  return (
    <header className="topbar">
      <div className="container topbar-row">
        <button className="icon-btn hide-desktop" onClick={onMenu} aria-label="Open menu">
          <Icon name="menu" />
        </button>
        <Brand />
        <MainNav />
        <div className="topbar-actions">
          <HeaderSearch />
          <Link to="/search" className="icon-btn hide-desktop" aria-label="Search">
            <Icon name="search" />
          </Link>
          <ModeToggle className="icon-btn hide-mobile" />
          <AccountMenu />
          <button
            type="button"
            className="icon-btn"
            aria-label={`Cart, ${count} items`}
            onClick={() => (cartOpen ? closeCart() : openCart())}
            aria-expanded={cartOpen}
          >
            <Icon name="bag" />
            {count > 0 && <span className="badge-dot">{count}</span>}
          </button>
        </div>
      </div>
    </header>
  );
}
