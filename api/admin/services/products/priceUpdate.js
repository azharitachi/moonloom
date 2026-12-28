// Bulk price changes: works out the plan, the database statements and the audit note.
import { badRequest } from '../../../shared/lib/http.js';
import { LIMITS } from '../../../shared/lib/limits.js';

// Changing many prices at once (Admin -> Products -> Update prices, from the screen or an Excel file).
// Pure planning, no database: `rows` are what is in the store now, `changes` are what the person asked for.
//
//   row:    { id, variant_id|null, name, variant, price, compare_at_price, cost_price, tba }
//           (a variant's price is null when it uses the product's price)
//   change: { product_id, variant_id?, price?, compare_at_price?, cost_price? }
//           a field that is missing is left alone; '' or null clears compare_at_price / cost_price / a variant's own price.
const MAX_CHANGES = 5000;
const FIELDS = ['price', 'compare_at_price', 'cost_price'];
const BIG_DROP = 0.5; // a price cut of more than half is probably a slip: say so
const BIG_RISE = 1; // and so is a price that more than doubles

const key = (id, variantId) => `${id}|${variantId || ''}`;
const label = (result) => (result.variant ? `${result.name} (${result.variant})` : result.name);
const blank = (value) => value === '' || value === null;

// whole rupees, or an error text
function rupees(value, name, { min }) {
  const number = typeof value === 'number' ? value : Number(String(value).replace(/[,\s]/g, ''));
  if (!Number.isFinite(number) || !Number.isInteger(number))
    return { error: `${name} must be a whole number of rupees.` };
  if (number < min) return { error: `${name} must be at least ${min}.` };
  if (number > LIMITS.price)
    return { error: `${name} is too large (at most ${LIMITS.price}). Check for an extra zero.` };
  return { value: number };
}

export function planPrices(rows, changes) {
  if (!Array.isArray(changes) || !changes.length) throw badRequest('There is nothing to change.');
  if (changes.length > MAX_CHANGES)
    throw badRequest(`More than ${MAX_CHANGES} rows at once. Split the file.`);
  const byKey = new Map(rows.map((row) => [key(row.id, row.variant_id), row]));
  const productOf = new Map(rows.filter((row) => !row.variant_id).map((row) => [row.id, row]));
  const edits = [];
  const errors = [];
  const warnings = [];
  let unchanged = 0;
  const seen = new Set();

  for (const ch of changes) {
    const row = byKey.get(key(ch.product_id, ch.variant_id));
    if (!row) {
      errors.push({
        name: String(ch.name || ch.product_id || '?'),
        message:
          'This product or variant is not in the store (it may have been deleted). Download the prices again.',
      });
      continue;
    }
    const who = label(row);
    if (seen.has(key(ch.product_id, ch.variant_id))) {
      errors.push({ name: who, message: 'It appears twice.' });
      continue;
    }
    seen.add(key(ch.product_id, ch.variant_id));
    if (row.tba) {
      errors.push({
        name: who,
        message: 'Its price is "to be announced". Set it in the product page when it launches.',
      });
      continue;
    }
    if (row.ask) {
      errors.push({
        name: who,
        message: 'It is set to "contact for price". Give it a price in the product page first.',
      });
      continue;
    }
    const isVariant = !!row.variant_id;
    const product = productOf.get(row.id) || row;
    const next = {};
    const bad = [];
    for (const field of FIELDS) {
      if (ch[field] === undefined) continue;
      if (blank(ch[field])) {
        if (field === 'price' && !isVariant) bad.push('The price cannot be empty.');
        else if (field === 'compare_at_price' && isVariant)
          continue; // variants have no compare-at price of their own
        else next[field] = null;
        continue;
      }
      if (field === 'compare_at_price' && isVariant) {
        bad.push('A variant has no "price before discount"; set it on the product.');
        continue;
      }
      const min = field === 'price' && !isVariant ? 1 : 0;
      const currentRupees = rupees(
        ch[field],
        {
          price: 'The price',
          compare_at_price: 'The price before discount',
          cost_price: 'The purchase price',
        }[field],
        { min },
      );
      if (currentRupees.error) bad.push(currentRupees.error);
      else next[field] = currentRupees.value;
    }
    if (bad.length) {
      errors.push({ name: who, message: bad.join(' ') });
      continue;
    }
    // what is stored: a price before discount only counts when it is higher; a variant priced like its product uses the product's price
    const finalPrice = 'price' in next ? next.price : row.price;
    if ('compare_at_price' in next || 'price' in next) {
      const cmp = 'compare_at_price' in next ? next.compare_at_price : row.compare_at_price;
      if (!isVariant && cmp && finalPrice != null && cmp <= finalPrice) {
        warnings.push({
          name: who,
          message: `The price before discount (${cmp}) is not higher than the price (${finalPrice}), so it was cleared.`,
        });
        next.compare_at_price = null;
      }
    }
    if (isVariant && 'price' in next && next.price === product.price) next.price = null;

    for (const item of Object.keys(next)) {
      if ((next[item] ?? null) === (row[item] ?? null)) delete next[item];
    }
    if (!Object.keys(next).length) {
      unchanged++;
      continue;
    }
    const from = row.price;
    const to = 'price' in next ? next.price : undefined;
    if (to != null && from) {
      if (to < from * (1 - BIG_DROP))
        warnings.push({
          name: who,
          message: `The price drops from ${from} to ${to}. Check it is right.`,
        });
      if (to > from * (1 + BIG_RISE))
        warnings.push({
          name: who,
          message: `The price more than doubles, from ${from} to ${to}. Check it is right.`,
        });
    }
    const cost =
      'cost_price' in next
        ? next.cost_price
        : (row.cost_price ?? (isVariant ? product.cost_price : null));
    const sells = 'price' in next ? next.price : (row.price ?? product.price);
    if (cost && sells && sells < cost && ('price' in next || 'cost_price' in next))
      warnings.push({
        name: who,
        message: `It sells for ${sells}, below what it costs you (${cost}).`,
      });
    edits.push({ row, next });
  }

  const preview = edits.flatMap(({ row, next }) =>
    Object.keys(next).map((field) => ({
      id: row.id,
      variant_id: row.variant_id || null,
      name: row.name,
      variant: row.variant || '',
      field,
      from: row[field] ?? null,
      to: next[field],
    })),
  );
  return {
    edits,
    preview,
    errors,
    warnings,
    counts: {
      products: edits.filter((edit) => !edit.row.variant_id).length,
      variants: edits.filter((edit) => edit.row.variant_id).length,
      unchanged,
    },
  };
}

// The SQL for the planned changes (one statement per product or variant that changes).
export function priceStatements(edits) {
  return edits.map(({ row, next }) => {
    const cols = Object.keys(next);
    const table = row.variant_id ? 'product_variants' : 'products';
    return [
      `UPDATE ${table} SET ${cols.map((col) => `${col} = ?`).join(', ')} WHERE id = ?`,
      [...cols.map((col) => next[col]), row.variant_id || row.id],
    ];
  });
}

// One line for the store's Activity page, with the first few changes spelled out.
export function auditNote({ counts, preview }) {
  const bits = [];
  if (counts.products) bits.push(`${counts.products} product${counts.products === 1 ? '' : 's'}`);
  if (counts.variants) bits.push(`${counts.variants} variant${counts.variants === 1 ? '' : 's'}`);
  const names = {
    price: 'price',
    compare_at_price: 'price before discount',
    cost_price: 'purchase price',
  };
  return {
    summary: `Updated prices of ${bits.join(' and ')}`,
    detail: Object.fromEntries(
      preview
        .slice(0, 12)
        .map((item) => [
          `${item.name}${item.variant ? ` (${item.variant})` : ''}: ${names[item.field]}`.slice(
            0,
            80,
          ),
          `${item.from ?? 'none'} → ${item.to ?? 'none'}`,
        ]),
    ),
  };
}
