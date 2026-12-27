import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import CartDrawer from '../cart/CartDrawer.jsx';
import AnnouncementBar from './AnnouncementBar.jsx';
import Footer from './Footer.jsx';
import Header from './Header.jsx';
import MenuDrawer from './MenuDrawer.jsx';
import TabBar from './TabBar.jsx';
import { useSettings } from '../../../shared/hooks/useSettings.js';

export default function Layout() {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { appointmentsOnly } = useSettings();

  useEffect(() => {
    window.scrollTo(0, 0);
    setMenuOpen(false);
  }, [pathname]);

  return (
    <>
      <AnnouncementBar />
      <Header onMenu={() => setMenuOpen(true)} />
      <main className="container page">
        <Outlet />
      </main>
      <Footer />
      {!appointmentsOnly && <TabBar />}
      {!appointmentsOnly && <CartDrawer hidden={/^\/order/.test(pathname)} />}
      <MenuDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
