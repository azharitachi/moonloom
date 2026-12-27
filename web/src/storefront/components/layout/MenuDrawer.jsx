import { Link } from 'react-router-dom';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { useSettings, useSite } from '../../../shared/hooks/useSettings.js';
import { useFetch } from '../../../shared/hooks/useFetch.js';
import ModeToggle from '../../../shared/components/ui/ModeToggle.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';

export default function MenuDrawer({ open, onClose }) {
  const { user, logout } = useAuth();
  const { data } = useFetch(() => catalogApi.categories(), []);
  const { nav } = useSite();
  const { appointments, appointmentsOnly } = useSettings();

  return (
    <Sheet open={open} onClose={onClose} title="Menu" variant="left">
      {!appointmentsOnly && (
        <>
          <nav className="menu-list">
            {nav.show_new && (
              <Link to="/shop?sort=newest">
                {nav.new_label} <Icon name="right" />
              </Link>
            )}
            {nav.show_sale && (
              <Link to="/shop?sale=1" className="nav-sale">
                {nav.sale_label} <Icon name="right" />
              </Link>
            )}
            <Link to="/deals">
              Offers &amp; deals <Icon name="right" />
            </Link>
            {(data?.items || []).map((item) => (
              <Link key={item.id} to={`/shop?category=${item.slug}`}>
                {item.name} <Icon name="right" />
              </Link>
            ))}
            <Link to="/shop">
              All products <Icon name="right" />
            </Link>
          </nav>
          <hr className="menu-divider" />
        </>
      )}
      <nav className="menu-list">
        {appointments && (
          <>
            <Link to="/book">
              Book an appointment <Icon name="right" />
            </Link>
            <Link to="/appointments">
              My appointments <Icon name="right" />
            </Link>
          </>
        )}
        <Link to="/track">
          Track your order <Icon name="right" />
        </Link>
        <Link to="/contact">
          Contact us <Icon name="right" />
        </Link>
        {user ? (
          <>
            <Link to="/shopper">
              My orders & account <Icon name="right" />
            </Link>
            {user.role === 'branch' && (
              <Link to="/branch">
                Branch orders <Icon name="right" />
              </Link>
            )}
            {user.role === 'admin' && (
              <Link to="/admin">
                Admin panel <Icon name="right" />
              </Link>
            )}
            <button
              className="menu-link-btn"
              onClick={() => {
                logout();
                onClose();
              }}
            >
              Log out
            </button>
          </>
        ) : (
          <>
            <Link to="/login">
              Log in <Icon name="right" />
            </Link>
            <Link to="/signup">
              Create account <Icon name="right" />
            </Link>
          </>
        )}
      </nav>
      <div className="menu-list">
        <ModeToggle className="menu-link-btn" label />
      </div>
    </Sheet>
  );
}
