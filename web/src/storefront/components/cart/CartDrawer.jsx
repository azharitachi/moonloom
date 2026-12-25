import { useEffect } from 'react';
import { useCart } from '../../context/CartContext.jsx';
import { useSideWidth } from '../../../shared/hooks/useSideWidth.js';
import { useWide } from '../../hooks/useWide.js';
import { useCartDrawer } from '../../context/CartDrawerContext.jsx';
import Icon from '../../../shared/components/ui/Icon.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { CartPanelBody, CartPanelFoot } from './CartPanel.jsx';

// Wide screen: a column docked beside the page. Narrow screen: a panel from the right over the page.
export default function CartDrawer({ hidden }) {
  const { open, touched, closeCart } = useCartDrawer();
  const { count } = useCart();
  const wide = useWide();
  const { width, handle } = useSideWidth('cart', 400);
  const docked = open && !hidden && wide;
  // a docked cart pushes the page (and the sticky header) to the left by its own width
  useEffect(() => {
    const root = document.documentElement;
    if (!docked) return undefined;
    root.classList.add('cart-docked');
    root.style.setProperty('--cart-w', `${width}px`);
    return () => {
      root.classList.remove('cart-docked');
      root.style.removeProperty('--cart-w');
    };
  }, [docked, width]);
  const title = count ? `Your cart (${count})` : 'Your cart';
  if (!open || hidden) return null;

  if (!docked && !touched) return null;
  if (docked)
    return (
      <aside className="cart-dock" aria-label="Cart" style={{ width }}>
        <div className="cart-resize" {...handle} />
        <header className="sheet-head">
          <h2>{title}</h2>
          <span className="row" style={{ gap: 0 }}>
            <button className="icon-btn" onClick={closeCart} aria-label="Close the cart">
              <Icon name="close" />
            </button>
          </span>
        </header>
        <div className="cd-scroll">
          <CartPanelBody />
        </div>
        <CartPanelFoot />
      </aside>
    );
  return (
    <Sheet open onClose={closeCart} title={title} variant="drawer" footer={<CartPanelFoot />}>
      <CartPanelBody />
    </Sheet>
  );
}
