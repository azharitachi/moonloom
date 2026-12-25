import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { catalogApi } from '../../shared/api/catalogApi.js';

const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);
const KEY = 'ml_cart';
const CODE_KEY = 'ml_coupon';

const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || [];
  } catch {
    return [];
  }
};

// A cart line: { variantId, productId, slug, name, image, size, color, price, qty, stock }
export function CartProvider({ children }) {
  const [items, setItems] = useState(load);
  const [code, setCodeState] = useState(() => localStorage.getItem(CODE_KEY) || '');
  const [quote, setQuote] = useState(null);
  const key = JSON.stringify(items.map((item) => [item.variantId, item.qty]));

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(items));
  }, [items]);

  const setCode = useCallback((item) => {
    const upperCase = (item || '').trim().toUpperCase();
    setCodeState(upperCase);
    if (upperCase) localStorage.setItem(CODE_KEY, upperCase);
    else localStorage.removeItem(CODE_KEY);
  }, []);

  // Ask the server what this cart costs with every promotion (and the typed code) applied.
  useEffect(() => {
    if (!items.length) {
      setQuote(null);
      return undefined;
    }
    let live = true;
    const currentSetTimeout = setTimeout(() => {
      catalogApi
        .quote(
          items.map((item) => ({ variantId: item.variantId, qty: item.qty })),
          code,
        )
        .then((query) => {
          if (!live) return;
          setQuote({ ...query, key });
          // today's stock replaces what the cart saw when the item was added (the quantity is left for the shopper to fix)
          const now = new Map((query.lines || []).map((line) => [line.variantId, line.stock]));
          setItems((prev) =>
            prev.some((item) => now.has(item.variantId) && now.get(item.variantId) !== item.stock)
              ? prev.map((item) =>
                  now.has(item.variantId) ? { ...item, stock: now.get(item.variantId) } : item,
                )
              : prev,
          );
        })
        .catch(() => live && setQuote(null));
    }, 120);
    return () => {
      live = false;
      clearTimeout(currentSetTimeout);
    };
  }, [key, code]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = useCallback((line) => {
    setItems((prev) => {
      const found = prev.find((item) => item.variantId === line.variantId);
      if (!found) return [...prev, { ...line, qty: Math.min(line.qty, line.stock) }];
      return prev.map((item) =>
        item.variantId === line.variantId
          ? { ...item, qty: Math.min(item.qty + line.qty, line.stock) }
          : item,
      );
    });
  }, []);

  const setQty = useCallback((variantId, qty) => {
    setItems((prev) =>
      prev.map((item) =>
        item.variantId === variantId
          ? { ...item, qty: Math.max(1, Math.min(qty, item.stock)) }
          : item,
      ),
    );
  }, []);

  const remove = useCallback(
    (variantId) => setItems((prev) => prev.filter((item) => item.variantId !== variantId)),
    [],
  );
  const clear = useCallback(() => {
    setItems([]);
    setCode('');
  }, [setCode]);

  const value = useMemo(
    () => ({
      items,
      add,
      setQty,
      remove,
      clear,
      code,
      setCode,
      quote: quote && quote.key === key ? quote : null,
      count: items.reduce((total, item) => total + item.qty, 0),
      subtotal: items.reduce((total, item) => total + item.qty * item.price, 0),
    }),
    [items, add, setQty, remove, clear, code, setCode, quote, key],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
