// Pricing a till cart: lines, promotions, a manual discount (which may need the manager PIN), tax and the total.
import { badRequest, HttpError } from '../../lib/http.js';
import { quoteLines } from '../discounts/index.js';
import { priceLines } from '../orders/pricing.js';
import { sweepIfActive } from '../stock/ledger.js';
import { optionText as optText, parseExtra } from '../../lib/options.js';
import * as rx from '../rx/index.js';
import * as loyalty from '../loyalty/index.js';
import * as tax from '../tax/index.js';
import { getStore as getFbrStore } from '../fbr/config.js';
import { MAX_LINES, MAX_QTY, intIn } from './shared.js';
import { checkPin, getSettings, needsManager } from './settings.js';
import { discountCeiling } from './discountRules.js';

// ---- pricing a cart --------------------------------------------------------------------------------------------------------------------
export function parseLines(list) {
  if (!Array.isArray(list) || !list.length) throw badRequest('Add at least one item');
  if (list.length > MAX_LINES) throw badRequest(`A sale can have at most ${MAX_LINES} lines`);
  return list.map((item) => {
    if (!item || typeof item.variantId !== 'string' || !item.variantId)
      throw badRequest('One of the items is not valid');
    return {
      variantId: item.variantId,
      qty: intIn(item.qty, 'Quantity', { min: 1, max: MAX_QTY }),
    };
  });
}

export function parseDiscount(discount) {
  if (discount == null || discount === '') return { type: 'amount', value: 0 };
  if (typeof discount !== 'object' || !['percent', 'amount'].includes(discount.type))
    throw badRequest('The discount must be a percent or an amount');
  const value =
    discount.type === 'percent'
      ? intIn(discount.value ?? 0, 'Discount percent', { min: 0, max: 100 })
      : intIn(discount.value ?? 0, 'Discount amount');
  return { type: discount.type, value };
}

// Prices the cart exactly as the sale will be recorded: shop promotions first, then the cashier's own discount.
export async function priceCart(db, cashier, body, { pin = true } = {}) {
  await sweepIfActive(db); // expired batches leave the shelf first
  const lines = parseLines(body.items);
  const base = await priceLines(db, lines, { strict: false });
  if (base.items.length !== new Set(lines.map((line) => line.variantId)).size)
    throw badRequest('One of the items is not available to sell');
  // stock of THIS branch (the total across branches is not what is on this shelf)
  const rows = await db.all(
    `SELECT variant_id, stock FROM branch_stock WHERE branch_id = ? AND variant_id IN (${base.items.map(() => '?').join(',')})`,
    [cashier.branch.id, ...base.items.map((item) => item.variant_id)],
  );
  const have = new Map(rows.map((row) => [row.variant_id, Number(row.stock)]));
  for (const item of base.items) {
    const entry = have.get(item.variant_id) || 0;
    if (entry < item.qty)
      throw new HttpError(
        400,
        entry <= 0
          ? `"${item.name}" (${optText(item, null, { sizeFirst: true, glue: ', ' })}) is out of stock at this branch`
          : `Only ${entry} of "${item.name}" (${optText(item, null, { sizeFirst: true, glue: ', ' })}) at this branch`,
        { code: 'short_stock', variantId: item.variant_id, have: entry },
      );
  }
  const code =
    typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase().slice(0, 30) : '';
  const currentQuoteLines = await quoteLines(db, base.items, code || undefined);
  if (code && currentQuoteLines.code && !currentQuoteLines.code.ok)
    throw badRequest(currentQuoteLines.code.message || 'That code cannot be used');
  const afterPromo = currentQuoteLines.subtotal - currentQuoteLines.discount;
  const disc = parseDiscount(body.discount);
  const manual = disc.type === 'percent' ? Math.round((afterPromo * disc.value) / 100) : disc.value;
  if (manual > afterPromo) throw badRequest('The discount is more than the bill');
  // The shop's own limits: a store-wide maximum and products that may not be discounted (or only a little). Nobody can go past
  // these, not even with the manager PIN.
  const storeMax = (await getSettings(db)).max_discount_pct;
  const room = await discountCeiling(db, currentQuoteLines, afterPromo, storeMax);
  if (manual > room.amount)
    throw badRequest(
      room.amount <= 0
        ? room.reason
        : `The most you can take off this bill is Rs. ${room.amount.toLocaleString('en-PK')}. ${room.reason}`,
    );
  let approvedBy = null;
  if (manual > 0 && afterPromo > 0 && (manual * 100) / afterPromo > cashier.maxDiscountPct + 1e-9) {
    const limitTxt =
      cashier.maxDiscountPct > 0
        ? `You can give up to ${cashier.maxDiscountPct}% yourself.`
        : 'You cannot give discounts yourself.';
    if (!pin) throw needsManager('discount', `That discount needs the manager's PIN. ${limitTxt}`);
    if (body.managerPin === undefined || body.managerPin === '')
      throw needsManager('discount', `That discount needs the manager's PIN. ${limitTxt}`);
    await checkPin(db, cashier, body.managerPin, 'discount');
    approvedBy = 'manager';
  }
  // FBR's per-invoice fee: added to every sale as its own line while FBR invoicing is on and a fee is set in the Console
  const fbrStore = await getFbrStore(db);
  const fee = fbrStore.enabled ? fbrStore.pos_fee : 0;
  // Loyalty points: the customer is found by phone number; points can pay part of the bill and the rest earns points
  const cfg = await loyalty.getConfig(db);
  const phone = cfg.enabled ? loyalty.normPhone(body.customer?.phone) : '';
  const member = phone ? await loyalty.memberByPhone(db, phone, cfg) : null;
  const goodsDue = afterPromo - manual;
  if (Number(body.points) > 0 && !member)
    throw badRequest(
      'Points can only be used by a customer who already has some. Enter their phone number.',
    );
  const redeem = loyalty.priceRedeem(cfg, member, body.points, goodsDue);
  const earned = phone ? loyalty.earnFor(cfg, goodsDue - redeem.discount) : 0;
  const taxCfg = await tax.getConfig(db);
  const taxed = tax.assess(taxCfg, currentQuoteLines.lines, {
    discount: currentQuoteLines.discount + manual + redeem.discount,
    shipping: 0,
  });
  const rxItems = await rx.flaggedProducts(
    db,
    base.items.map((item) => item.product_id),
  ); // pharmacy: needs a prescription
  return {
    rx: rxItems,
    lines: taxed.lines,
    tax: taxed.tax,
    taxIncluded: taxed.included,
    taxNote: taxed.note,
    subtotal: currentQuoteLines.subtotal,
    promoDiscount: currentQuoteLines.discount,
    applied: currentQuoteLines.applied,
    code: currentQuoteLines.code?.ok ? currentQuoteLines.code.code : null,
    usedIds: currentQuoteLines.usedIds,
    manual,
    room,
    fee,
    total: afterPromo - manual - redeem.discount + fee + taxed.added,
    points: {
      enabled: cfg.enabled,
      phone,
      member,
      earned,
      used: redeem.points,
      discount: redeem.discount,
      max: member ? loyalty.maxUsable(cfg, member.balance, goodsDue) : 0,
    },
    approvedBy,
    disc,
  };
}

export async function quote(db, cashier, body) {
  const item = await priceCart(db, cashier, body, { pin: false }).catch((error) => {
    // a quote just reports that a discount needs approval, it never asks for the PIN
    if (error instanceof HttpError && error.details?.code === 'needs_manager') return { error };
    throw error;
  });
  if (item.error) return { ok: false, error: item.error.message, details: item.error.details };
  return {
    ok: true,
    rx_required: item.rx.length > 0,
    rx_products: item.rx.map((entry) => entry.name),
    subtotal: item.subtotal,
    promo_discount: item.promoDiscount,
    manual_discount: item.manual,
    discount_room: {
      amount: item.room.amount,
      blocked: item.room.blocked,
      reason: item.room.reason,
      cashier_pct: cashier.maxDiscountPct,
    },
    fee: item.fee,
    tax: item.tax,
    tax_included: item.taxIncluded,
    tax_info: item.taxNote ? JSON.parse(item.taxNote) : null,
    total: item.total,
    loyalty: item.points.enabled
      ? {
          member: item.points.member && {
            name: item.points.member.name,
            balance: item.points.member.balance,
          },
          earn: item.points.earned,
          used: item.points.used,
          discount: item.points.discount,
          max_usable: item.points.max,
        }
      : null,
    lines: item.lines.map((line) => ({
      variant_id: line.variant_id,
      name: line.name,
      size: line.size,
      color: line.color,
      extra: parseExtra(line.extra),
      qty: line.qty,
      price: line.price,
      original_price: line.original_price ?? null,
      max_discount_pct: item.room.caps.get(line.variant_id) ?? 100,
    })),
    applied: item.applied.map((entry) => ({ name: entry.name, amount: entry.amount })),
  };
}
