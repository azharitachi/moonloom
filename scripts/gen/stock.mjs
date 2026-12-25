import { chunk } from '../../api/storefront/lib/chunk.js';
// Putting stock in the right places, the way the store allows it. Used by the branches and warehouses steps.
// How it goes in depends on the store's setup:
//   no branches or warehouses -> typed on the product (done when the product is made)
//   branches only             -> typed per branch
//   warehouses on             -> typing is switched off, so stock arrives by receipts (in small batches)
// It also makes the awkward cases on purpose: low stock sitting in one place, one place running out, expiry batches
// (one far away, one close), minimum levels that low items fall under, and a stock count with corrections.

const ROWS = 40; // rows per request: the API allows more, but big batches time out
const day = (number) => new Date(Date.now() + number * 864e5).toISOString().slice(0, 10);

// How much of a variant's total one place holds. i = which place, count = how many places, n = the variant's number in the run.
export function share(total, index, count, number) {
  if (total <= 0) return 0;
  if (count === 1) return total;
  if (total <= 3) return index === 0 ? total : 0; // low stock sits in one place only
  const weights = Array.from({ length: count }, (_, position) => (position === 0 ? 2 : 1));
  const round = Math.round(
    (total * weights[index]) / weights.reduce((currentTotal, weight) => currentTotal + weight, 0),
  );
  return number % 8 === 7 && index === count - 1 ? 0 : round; // now and then one place has none of it
}

// every variant of the products in this run, with the total the plan wants
export function wanted(ctx) {
  return ctx.products.flatMap((product) =>
    product.variants.map((variant) => ({
      variantId: variant.id,
      productId: product.id,
      total: ctx.planned.has(variant.id) ? ctx.planned.get(variant.id) : variant.stock || 10,
      expiry: ctx.expiryProduct?.id === product.id || !!ctx.expiryProducts?.has(product.id),
    })),
  );
}

async function receipts(ctx, loc, rows, tag, errors) {
  const send = async (items, label) => {
    for (const part of chunk(items, ROWS)) {
      const admin = await ctx.admin('POST', '/stock/receipts', {
        loc_type: loc.type,
        loc_id: loc.id,
        supplier: `Generator supplier ${tag}`,
        reference: `GEN-${tag}${label}`,
        items: part,
      });
      if (!admin.ok) {
        // a product that needs expiry dates (the store set that up before): remember it and start again with dates
        const match = /^Row (\d+): .*has an expiry date/.exec(admin.json?.error || '');
        const at = match && part[Number(match[1]) - 1];
        const pid = at && rows.find((row) => row.variantId === at.variant_id)?.productId;
        if (pid) {
          (ctx.expiryProducts ||= new Set()).add(pid);
          return 'retry';
        }
        errors.push(admin.json?.error || admin.status);
        return false;
      }
    }
    return true;
  };
  const plain = rows.filter((row) => !row.expiry && row.qty > 0);
  const dated = rows.filter((row) => row.expiry && row.qty > 0);
  let ok = await send(
    plain.map((item) => ({ variant_id: item.variantId, qty: item.qty, unit_cost: 300 })),
    '',
  );
  if (ok === 'retry') return 'retry';
  if (ok && dated.length) {
    // two deliveries of a dated product: a good one, and one that runs out soon
    ok = await send(
      dated.map((item) => ({
        variant_id: item.variantId,
        qty: Math.max(1, Math.round(item.qty * 0.8)),
        batch_no: `B-${tag}-A`,
        expiry_date: day(180),
        unit_cost: 300,
      })),
      '-A',
    );
    if (ok === 'retry') return 'retry';
    if (ok)
      ok = await send(
        dated.map((item) => ({
          variant_id: item.variantId,
          qty: Math.max(1, Math.round(item.qty * 0.2)),
          batch_no: `B-${tag}-B`,
          expiry_date: day(25),
          unit_cost: 300,
        })),
        '-B',
      );
  }
  return ok;
}

async function typed(ctx, branch, rows, errors) {
  for (const part of chunk(rows, ROWS)) {
    const admin = await ctx.admin('PUT', `/admin/branches/${branch.id}/stock`, {
      items: part.map((item) => ({ variantId: item.variantId, stock: item.qty })),
    });
    if (!admin.ok) {
      errors.push(admin.json?.error || admin.status);
      return false;
    }
  }
  return true;
}

// Stocks each place. places: [{ type: 'branch' | 'warehouse', id, name }]. Returns how many stock lines went in, and what failed.
export async function fill(ctx, places, { tag, reserve = false } = {}) {
  const all = wanted(ctx);
  const errors = [];
  let lines = 0;
  for (const [key, place] of places.entries()) {
    const rows = all.map((item, index) => ({
      ...item,
      // a warehouse is the reserve: it holds the whole planned amount; branches split it unevenly
      qty: reserve ? item.total : share(item.total, key, places.length, index),
    }));
    const loc = { type: place.type, id: place.id };
    const mine = [];
    let ok;
    if (place.type === 'branch' && !ctx.flags.warehouses) ok = await typed(ctx, place, rows, mine);
    else ok = false;
    if (!ok) {
      const before = mine.length;
      for (let counter = 0; counter < 12; counter++) {
        const rs = rows.map((row) => ({
          ...row,
          expiry: row.expiry || !!ctx.expiryProducts?.has(row.productId),
        }));
        ok = await receipts(ctx, loc, rs, tag, mine);
        if (ok !== 'retry') break;
      }
      if (!ok && before === 0) mine.unshift('typing stock in is off');
    }
    if (ok) lines += rows.filter((row) => row.qty > 0).length;
    else errors.push(`${place.name}: ${[...new Set(mine)].join(' / ')}`);
  }
  return { lines, errors };
}

// minimum levels, so the low items show up as "running low"; and a count with a few corrections
export async function levelsAndCount(ctx, place) {
  const loc = { loc_type: place.type, loc_id: place.id };
  const rows = wanted(ctx).filter((item) => item.total > 0);
  for (const part of chunk(rows, 200))
    await ctx.admin('PUT', '/stock/levels', {
      ...loc,
      items: part.map((item) => ({ variant_id: item.variantId, min_qty: 5, target_qty: 40 })),
    });
  const sample = rows.filter((row) => !row.expiry && row.total > 4).slice(0, 3);
  if (!sample.length) return false;
  const admin = await ctx.admin('POST', '/stock/counts', {
    ...loc,
    note: 'Generated count',
    items: sample.map((item) => ({
      variant_id: item.variantId,
      counted: Math.max(0, item.total - 1),
    })),
  });
  return admin.ok;
}
