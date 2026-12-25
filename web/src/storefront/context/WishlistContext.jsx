import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { accountApi } from '../api/accountApi.js';
import { useToast } from '../../shared/components/ui/Toast.jsx';
import { useAuth } from '../../shared/context/AuthContext.jsx';

const WishlistContext = createContext({ has: () => false, toggle: () => {}, count: 0 });
export const useWishlist = () => useContext(WishlistContext);

// Saved items (heart button). Guests are invited to log in instead.
export function WishlistProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const { pathname, search } = useLocation();
  const [ids, setIds] = useState(() => new Set());

  useEffect(() => {
    if (!user || user.role !== 'customer') {
      setIds(new Set()); // staff have no wishlist
      return;
    }
    accountApi
      .wishlist()
      .then((result) => setIds(new Set(result.ids)))
      .catch(() => {});
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback(
    async (productId) => {
      if (!user) {
        toast('Log in to save items', {
          to: `/login?next=${encodeURIComponent(pathname + search)}`,
          label: 'Log in',
        });
        return;
      }
      const on = ids.has(productId);
      setIds((prev) => {
        const next = new Set(prev);
        on ? next.delete(productId) : next.add(productId);
        return next;
      }); // optimistic
      try {
        await (on ? accountApi.unwish(productId) : accountApi.wish(productId));
        toast(
          on ? 'Removed from saved items' : 'Saved',
          on ? undefined : { to: '/shopper?tab=saved', label: 'View saved' },
        );
      } catch (error) {
        setIds((prev) => {
          const next = new Set(prev);
          on ? next.add(productId) : next.delete(productId);
          return next;
        });
        toast(error.message);
      }
    },
    [user, ids, toast, pathname, search],
  );

  const value = useMemo(
    () => ({ has: (id) => ids.has(id), toggle, count: ids.size }),
    [ids, toggle],
  );
  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
}
