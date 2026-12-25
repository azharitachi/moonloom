import { useMemo } from 'react';
import { calcShipping } from '../lib/shipping.js';
import { useCart } from '../context/CartContext.jsx';
import { useSettings } from '../../shared/hooks/useSettings.js';
import { useFulfilment } from '../lib/fulfilmentStore.js';
import { taxOf } from '../../shared/lib/tax.js';

// The cart as it will be charged: promotions and coupon applied (server quote), with a plain fallback while loading.
export function useCartView() {
  const cart = useCart();
  const settings = useSettings();
  const { quote } = cart;
  const currentUseFulfilment = useFulfilment();
  return useMemo(() => {
    const by = new Map((quote?.lines || []).map((line) => [line.variantId, line]));
    // what stops a line from being bought today: gone | soon | low (with the stock left)
    const bad = new Map((quote?.problems || []).map((problem) => [problem.variantId, problem]));
    const subtotal = quote ? quote.subtotal : cart.subtotal;
    const discount = quote ? quote.discount : 0;
    let shipping = quote ? quote.shipping : calcShipping(subtotal, settings);
    if (settings.branches) {
      // branch stores: pickup is free, a branch may have its own delivery fee
      if (currentUseFulfilment.method === 'pickup') shipping = 0;
      else if (currentUseFulfilment.fee != null)
        shipping =
          settings.freeShippingOver > 0 && subtotal - discount >= settings.freeShippingOver
            ? 0
            : currentUseFulfilment.fee;
    }
    // sales tax, from the lines (the server sends each line's rate) and the shipping chosen here
    const taxLines = (quote?.lines || []).map((line) => ({
      amount: line.price * line.qty,
      rate: line.taxRate,
    }));
    const taxFor = (extra = 0) =>
      taxOf(settings.tax, taxLines, { discount: discount + extra, shipping });
    const base = taxFor(0);
    return {
      ...cart,
      tax: base.tax,
      taxIncluded: base.included,
      taxAdded: base.added,
      taxFor,
      quoted: !!quote,
      subtotal,
      discount,
      shipping,
      total: subtotal - discount + shipping + base.added,
      applied: quote?.applied || [],
      savings: quote?.savings || 0,
      couponResult: quote?.code || null,
      priceOf: (index) => by.get(index.variantId)?.price ?? index.price,
      originalOf: (index) => by.get(index.variantId)?.original ?? index.price,
      problemOf: (index) => bad.get(index.variantId) || null,
      blocked: bad.size > 0,
      promoOf: (index) => by.get(index.variantId)?.promo || null,
    };
  }, [cart, settings, quote, currentUseFulfilment]);
}
