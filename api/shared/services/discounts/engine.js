// Pure pricing rules for promotions. No database in here, so every rule is easy to test.
//
//   1. Product / variant discounts cut the unit price (best single offer per item, offers never stack).
//   2. Bundles then replace a complete set of items with the bundle price.
//   3. One order-level discount (best of the automatic ones and the typed code) comes off the rest.

export const isLive = (data, now) =>
  !!data.is_active &&
  (!data.starts_at || data.starts_at <= now) &&
  (!data.ends_at || data.ends_at > now) &&
  (data.usage_limit == null || data.used_count < data.usage_limit);

const cutPrice = (discount, price) => {
  if (discount.type === 'percent')
    return Math.max(1, Math.round((price * (100 - discount.value)) / 100));
  if (discount.type === 'amount') return Math.max(1, price - discount.value);
  return price;
};

const covers = (data, productId, variantId) =>
  data.items.some(
    (item) => item.product_id === productId && (!item.variant_id || item.variant_id === variantId),
  );

// Best product/variant offer for one variant. Returns { price, discount } (discount = null when none applies).
export function bestItemOffer(discounts, productId, variantId, price) {
  let best = { price, discount: null };
  for (const discount of discounts) {
    if (discount.kind !== 'product' && discount.kind !== 'variant') continue;
    if (!covers(discount, productId, variantId)) continue;
    const next = cutPrice(discount, price);
    if (next < best.price) best = { price: next, discount };
  }
  return best;
}

// Which codes are usable, and why not.
function findCode(discounts, code, now) {
  const wanted = String(code || '')
    .trim()
    .toUpperCase();
  if (!wanted) return { status: 'none' };
  const data = discounts.find(
    (discount) => (discount.code || '').toUpperCase() === wanted && discount.is_active,
  );
  if (!data) return { status: 'invalid', message: 'That code is not valid.' };
  if (data.starts_at && data.starts_at > now)
    return { status: 'invalid', message: 'This code is not active yet.' };
  if (data.ends_at && data.ends_at <= now)
    return { status: 'invalid', message: 'This code has expired.' };
  if (data.usage_limit != null && data.used_count >= data.usage_limit)
    return { status: 'invalid', message: 'This code has been fully used.' };
  return { status: 'ok', discount: data, code: wanted };
}

function applyBundles(lines, bundles) {
  const pool = lines.map((line) => ({ left: line.qty, price: line.price, line }));
  const applied = [];
  const ranked = [...bundles].sort((left, right) => right.items.length - left.items.length);
  for (const item of ranked) {
    const match = (it, entry) =>
      entry.line.product_id === it.product_id &&
      (!it.variant_id || entry.line.variant_id === it.variant_id);
    const sets = Math.min(
      ...item.items.map((it) =>
        Math.floor(
          pool.filter((entry) => match(it, entry)).reduce((total, entry) => total + entry.left, 0) /
            it.qty,
        ),
      ),
    );
    if (!Number.isFinite(sets) || sets < 1) continue;
    let sum = 0;
    for (const it of item.items) {
      let need = it.qty * sets;
      for (const entry of pool.filter((element) => match(it, element))) {
        const take = Math.min(entry.left, need);
        sum += take * entry.price;
        entry.left -= take;
        need -= take;
      }
    }
    const perSet = sum / sets;
    const setPrice =
      item.type === 'fixed'
        ? item.value
        : item.type === 'percent'
          ? Math.round((perSet * (100 - item.value)) / 100)
          : perSet - item.value;
    const amount = Math.round((perSet - Math.max(1, setPrice)) * sets);
    if (amount > 0) applied.push({ id: item.id, name: item.name, kind: 'bundle', amount, sets });
    else {
      // not a saving: give the items back
      for (const it of item.items)
        for (const entry of pool.filter((element) => match(it, element)))
          entry.left = entry.line.qty;
    }
  }
  return applied;
}

// lines: [{ variant_id, product_id, qty, base_price }]  ->  priced lines + totals (without delivery)
export function quote({ lines, discounts, code, now }) {
  const entered = findCode(discounts, code, now);
  const live = discounts.filter(
    (currentDiscount) => isLive(currentDiscount, now) && !currentDiscount.code,
  );
  if (entered.status === 'ok') live.push(entered.discount);

  const priced = lines.map((line) => {
    const offer = bestItemOffer(live, line.product_id, line.variant_id, line.base_price);
    return {
      ...line,
      price: offer.price,
      original_price: line.base_price,
      promo: offer.discount && { id: offer.discount.id, name: offer.discount.name },
    };
  });
  const subtotal = priced.reduce((total, item) => total + item.price * item.qty, 0);

  const applied = applyBundles(
    priced,
    live.filter((item) => item.kind === 'bundle'),
  );
  const bundleTotal = applied.reduce((total, item) => total + item.amount, 0);
  const afterBundles = subtotal - bundleTotal;

  let codeMessage = entered.status === 'invalid' ? entered.message : '';
  let best = null;
  for (const item of live.filter((entry) => entry.kind === 'order')) {
    if (item.min_order > 0 && afterBundles < item.min_order) {
      if (entered.discount?.id === item.id)
        codeMessage = `Add Rs. ${(item.min_order - afterBundles).toLocaleString('en-PK')} more to use this code.`;
      continue;
    }
    const amount =
      item.type === 'percent'
        ? Math.round((afterBundles * item.value) / 100)
        : Math.min(item.value, afterBundles);
    if (amount > 0 && (!best || amount > best.amount))
      best = { id: item.id, name: item.name, kind: 'order', amount };
  }
  if (best) applied.push(best);

  // The typed code counts as accepted when it is what gave a saving (or is a product/bundle code that matched something).
  const codeUsed =
    entered.status === 'ok' &&
    (applied.some((item) => item.id === entered.discount.id) ||
      priced.some((item) => item.promo?.id === entered.discount.id));
  if (entered.status === 'ok' && !codeUsed && !codeMessage)
    codeMessage = 'This code does not apply to the items in your cart.';

  const discount = applied.reduce((total, item) => total + item.amount, 0);
  const itemSavings = priced.reduce(
    (total, item) => total + (item.original_price - item.price) * item.qty,
    0,
  );
  return {
    lines: priced,
    subtotal,
    applied,
    discount,
    savings: itemSavings + discount,
    code:
      entered.status === 'none'
        ? null
        : {
            code: entered.code || String(code).trim().toUpperCase(),
            ok: codeUsed,
            message: codeUsed ? '' : codeMessage,
          },
    usedIds: [
      ...new Set([
        ...applied.map((item) => item.id),
        ...priced.filter((item) => item.promo).map((item) => item.promo.id),
      ]),
    ],
  };
}
