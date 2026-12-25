// Shopper: current deals, and the price of a cart with discounts applied.
import { Hono } from 'hono';
import { badRequest } from '../../shared/lib/http.js';
import * as settingsRepo from '../../shared/repos/settingsRepo.js';
import { publicDeals, quoteLines } from '../../shared/services/discounts/index.js';
import { priceLines, shippingFor } from '../../shared/services/orders/pricing.js';
import * as tax from '../../shared/services/tax/index.js';

const app = new Hono();

// Promotions running right now (Deals page, home strip).
app.get('/deals', async (context) => context.json(await publicDeals(context.get('db'))));

// Live price of a cart: promotions + optional coupon code. Read-only, so no app token is needed.
app.post('/cart/quote', async (context) => {
  const db = context.get('db');
  const body = await context.req.json().catch(() => ({}));
  const raw = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 50)
    .map((item) => ({
      variantId: String(item.variantId || ''),
      qty: Math.max(1, Math.min(20, Number(item.qty) || 1)),
    }))
    .filter((item) => item.variantId);
  if (!raw.length) throw badRequest('Your cart is empty');
  const { items, problems } = await priceLines(db, raw, { strict: false });
  const stockOf = new Map(items.map((item) => [item.variant_id, Math.max(0, item.stock)]));
  const currentQuoteLines = await quoteLines(db, items, body.code);
  const settings = await settingsRepo.getAll(db);
  const shipping = shippingFor(currentQuoteLines.subtotal - currentQuoteLines.discount, settings);
  const taxed = tax.assess(await tax.getConfig(db), currentQuoteLines.lines, {
    discount: currentQuoteLines.discount,
    shipping,
  });
  return context.json({
    lines: currentQuoteLines.lines.map((line) => ({
      variantId: line.variant_id,
      price: line.price,
      original: line.original_price,
      qty: line.qty,
      stock: stockOf.get(line.variant_id), // today's stock, so the cart never relies on what it saw when the item was added
      promo: line.promo,
      taxRate: taxed.lines.find((row) => row.variant_id === line.variant_id)?.tax_rate ?? null,
    })),
    problems,
    subtotal: currentQuoteLines.subtotal,
    applied: currentQuoteLines.applied,
    discount: currentQuoteLines.discount,
    savings: currentQuoteLines.savings,
    code: currentQuoteLines.code,
    shipping,
    tax: taxed.tax,
    taxIncluded: taxed.included,
    total: currentQuoteLines.subtotal - currentQuoteLines.discount + shipping + taxed.added,
  });
});

export default app;
