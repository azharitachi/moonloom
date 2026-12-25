// What the store may hold (products, categories, promotions), counted on the server, and the "no room left" messages.
import { HttpError } from '../../../shared/lib/http.js';
import * as subscription from '../../../shared/services/store/subscription.js';
import { LIMITS } from '../../../shared/lib/limits.js';

// What this store may hold (set by the person who sells the service, kept in the store_limits table, read-only for the app).
// Every way of adding things goes through here on the SERVER: the admin screens, direct API calls with a stolen admin login,
// and the Excel import. 0 or no row = no limit.
export const KINDS = {
  products: { table: 'products', column: 'max_products', word: 'products' },
  categories: { table: 'categories', column: 'max_categories', word: 'categories' },
  promotions: { table: 'discounts', column: 'max_promotions', word: 'promotions' },
};

export async function getLimits(db) {
  let row = null;
  try {
    row = await db.first(
      'SELECT max_products, max_categories, max_promotions, max_variants FROM store_limits WHERE id = 1',
    );
  } catch {
    /* table not created yet: no limits */
  }
  return {
    products: Number(row?.max_products) || 0,
    categories: Number(row?.max_categories) || 0,
    promotions: Number(row?.max_promotions) || 0,
    variants: Number(row?.max_variants) || 0,
  };
}

// Variants one product may have here: the plan's number, never above the usual maximum.
export async function variantCap(db) {
  const planned = (await getLimits(db)).variants;
  return planned ? Math.min(planned, LIMITS.maxVariants) : LIMITS.maxVariants;
}

export const countOf = async (db, kind) =>
  Number((await db.first(`SELECT COUNT(*) AS n FROM ${KINDS[kind].table}`))?.n || 0);

export async function snapshot(db) {
  const limits = await getLimits(db);
  const out = {};
  for (const kind of Object.keys(KINDS))
    out[kind] = { limit: limits[kind], used: await countOf(db, kind) };
  return out;
}

const contact = (text) =>
  text?.support?.email || text?.support?.phone || text?.support?.whatsapp || '';
export function limitMessage(kind, limit, text) {
  const currentContact = contact(text);
  return `Your plan allows up to ${limit} ${KINDS[kind].word}. Remove some, or ask ${text?.support?.name || 'us'}${currentContact ? ` (${currentContact})` : ''} to raise the limit.`;
}
const limitError = (kind, limit, used, text) =>
  new HttpError(403, limitMessage(kind, limit, text), { code: 'limit_reached', kind, limit, used });

// Before adding `adding` new things of this kind.
export async function assertRoom(db, kind, adding = 1) {
  const limit = (await getLimits(db))[kind];
  if (!limit) return;
  const used = await countOf(db, kind);
  if (used + adding > limit) throw limitError(kind, limit, used, await subscription.status(db));
}

// Right after adding one: two requests at the same moment could both pass the check above. If the store is now over its limit
// the newest one is taken back out and refused.
export async function assertAfter(db, kind, undo) {
  const limit = (await getLimits(db))[kind];
  if (!limit) return;
  const used = await countOf(db, kind);
  if (used > limit) {
    await undo();
    throw limitError(kind, limit, used - 1, await subscription.status(db));
  }
}

// For the Excel import: the numbers the file would leave the store with. Only NEW things count, so a store that is already over
// its limit can still update what it has.
export async function importErrors(
  db,
  { newProducts, newCategories, mostVariants = 0, replace = false },
) {
  const limits = await getLimits(db);
  const status = await subscription.status(db);
  const errors = [];
  for (const [kind, add, sheet] of [
    ['products', newProducts, 'Products'],
    ['categories', newCategories, 'Categories'],
  ]) {
    if (!limits[kind] || add <= 0) continue;
    const used = replace ? 0 : await countOf(db, kind); // replace mode empties the catalogue first
    if (used + add > limits[kind])
      errors.push({
        sheet,
        message: `${limitMessage(kind, limits[kind], status)} The store has ${used} and this file adds ${add} new.`,
      });
  }
  const cap = await variantCap(db);
  if (mostVariants > cap)
    errors.push({
      sheet: 'Products',
      message: `Your plan allows up to ${cap} variants for one product. The file has a product with ${mostVariants}.`,
    });
  return errors;
}
