import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { ToastProvider } from '../shared/components/ui/Toast.jsx';
import { ConfirmProvider } from '../shared/components/ui/Confirm.jsx';
import { AuthProvider } from '../shared/context/AuthContext.jsx';
import { CartProvider } from '../storefront/context/CartContext.jsx';
import { CartDrawerProvider } from '../storefront/context/CartDrawerContext.jsx';
import { WishlistProvider } from '../storefront/context/WishlistContext.jsx';
import '../shared/styles/base.css';
import '../shared/styles/ui.css';
import '../shared/styles/layout.css';
import '../storefront/styles/shop.css';
import '../storefront/styles/listing.css';
import '../storefront/styles/book.css';
import '../shared/components/staff/impersonation.css';
import '../admin/styles/admin.css';
import '../admin/styles/admin-theme.css';
import '../admin/styles/help.css';
import '../shared/styles/maintenance.css';

import { startMode } from '../shared/lib/mode.js';
import { getSettings, loadSettings, setSettings } from '../shared/lib/siteStore.js';

startMode();
await loadSettings();

// Admin → Appearance shows the real storefront in an iframe (?preview=1) and sends it the unsaved draft.
const isPreview = window.self !== window.top && new URLSearchParams(location.search).has('preview');
function Root() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    // the real look arrived after a slow start: draw the page again with it
    const late = () => setVersion((previousVersion) => previousVersion + 1);
    window.addEventListener('moonloom-settings', late);
    return () => window.removeEventListener('moonloom-settings', late);
  }, []);
  useEffect(() => {
    if (!isPreview) return undefined;
    const onMsg = (error) => {
      if (
        error.origin !== location.origin ||
        error.data?.type !== 'moonloom-preview' ||
        !error.data.site
      )
        return;
      setSettings({ ...getSettings(), site: error.data.site });
      setVersion((previousVersion) => previousVersion + 1);
    };
    window.addEventListener('message', onMsg);
    window.parent.postMessage({ type: 'moonloom-preview-ready' }, location.origin);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  return <App key={version} />;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter useTransitions={false}>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <CartProvider>
              <CartDrawerProvider>
                <WishlistProvider>
                  <Root />
                </WishlistProvider>
              </CartDrawerProvider>
            </CartProvider>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
