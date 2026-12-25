import { createContext, useCallback, useContext, useMemo, useState } from 'react';

// The cart is a side panel, not a page. On a wide screen it is docked beside the page and open by default: it stays while
// the shopper navigates and shops, and after a reload, until they close it with the X (the cart icon opens it again; the
// choice is remembered in this browser). On a narrow screen it is a panel over the page that opens from the cart icon.
const Ctx = createContext(null);
export const useCartDrawer = () => useContext(Ctx);
const KEY = 'ml_cart_open'; // '0' = the shopper closed it

export function CartDrawerProvider({ children }) {
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) !== '0');
  const [touched, setTouched] = useState(false); // opened by the shopper in this visit (a remembered "open" must not cover a phone screen on load)
  const set = useCallback((other) => {
    setOpen(other);
    try {
      localStorage.setItem(KEY, other ? '1' : '0');
    } catch {
      /* not remembered in private mode */
    }
  }, []);
  const openCart = useCallback(() => {
    setTouched(true);
    set(true);
  }, [set]);
  const closeCart = useCallback(() => set(false), [set]);
  const value = useMemo(
    () => ({ open, touched, openCart, closeCart }),
    [open, touched, openCart, closeCart],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
