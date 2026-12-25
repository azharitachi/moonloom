import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useCartDrawer } from '../context/CartDrawerContext.jsx';

// There is no cart page any more: the cart lives in the side panel. Old links and bookmarks to /cart open the panel on the home page.
export default function CartRedirect() {
  const { openCart } = useCartDrawer();
  useEffect(() => openCart(), [openCart]);
  return <Navigate to="/" replace />;
}
